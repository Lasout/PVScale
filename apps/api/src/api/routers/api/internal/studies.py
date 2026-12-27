"""The sizing study: the full run, and the production preview the sliders call.

Both routes are thin on purpose — :mod:`api.solar.study` owns the order of the calculation — and
both do the same thing with a failure: a request that matches no tariff or no parseable export is the
caller's to fix (422, with the domain message), while PVGIS giving up is not. A study answers from
the local clear-sky model when PVGIS is down, and says so in `source`; only an escape it cannot
absorb becomes a 503.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated

from fastapi import APIRouter, Body, HTTPException

from api.solar import consumption, pvgis, study, tariffs
from api.solar.models import (
    ProductionPreview,
    ProductionRequest,
    StudyRequest,
    StudyResponse,
)

# The tree mounts this module at `/api/studies`.
router = APIRouter(tags=["studies"])

INVALID_REQUEST = "La demande ne correspond à aucune offre du catalogue, ou le fichier de consommation est illisible."
PVGIS_UNAVAILABLE = "La production n'a pas pu être estimée."

# Shared by both operations, so the spec and the generated client describe the same two failures.
RESPONSES = {
    422: {"description": INVALID_REQUEST},
    503: {"description": PVGIS_UNAVAILABLE},
}


@contextmanager
def _domain_errors() -> Iterator[None]:
    """Map the domain's own errors onto this API's two failure shapes.

    The tariff grid and the consumption parser reject user input, and their message names the fix
    ("L'option Base n'existe pas en 36 kVA..."), so it becomes the 422's `detail`. `PvgisUnavailable`
    carries the sentence the UI shows, `reason`, which becomes the 503's.
    """
    try:
        yield
    except (tariffs.TariffError, consumption.ConsumptionError) as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except pvgis.PvgisUnavailable as error:
        raise HTTPException(status_code=503, detail=error.reason) from error


@router.post("", operation_id="study_run", summary="Size a photovoltaic installation", responses=RESPONSES)
async def study_run(payload: Annotated[StudyRequest, Body()]) -> StudyResponse:
    """The whole study for one site: a year of hourly production and consumption, every
    kilowatt-peak and battery size of the grid, their bills, their payback and their verdict, plus
    the monthly and typical-day curves the charts draw.

    `source` says where the production came from. PVGIS down is not a failure: `provider` is then
    `estimation`, `degraded` is true and `reason` tells the user why.
    """
    with _domain_errors():
        return await study.run(payload)


@router.post(
    "/preview",
    operation_id="study_preview",
    summary="Production for 1 kWc, for the form's sliders",
    responses=RESPONSES,
)
async def study_preview(payload: Annotated[ProductionRequest, Body()]) -> ProductionPreview:
    """The same production model as the study, reduced to what the form needs while the user moves
    a slider: the yearly and monthly kWh per installed kWc, and the best and worst month.

    No consumption, no prices and no battery: this answer does not depend on them.
    """
    with _domain_errors():
        return await study.preview(payload)
