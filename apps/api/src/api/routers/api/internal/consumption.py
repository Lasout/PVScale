"""Reading a meter export into the figures the chart shows, before any production is fetched.

The form posts the file's text plus the site, so the parser can place each reading on the site's own
clock: the same export read from Cayenne and from Lille does not cover the same hours of the day.
The year only decides which hourly grid the profile is projected onto, so it defaults to the PVGIS
year the study will use.
"""

from typing import Annotated

from fastapi import APIRouter, Body, HTTPException

from api.solar import consumption as consumption_reader
from api.solar.models import (
    ConsumptionAnalyseRequest,
    ConsumptionAnalyseResponse,
    ConsumptionInfo,
)
from api.solar.pvgis import DEFAULT_YEAR

# The tree mounts this module at `/api/consumption`.
router = APIRouter(tags=["consumption"])

# The 422's `detail` is the domain error's own message, verbatim: it names what to fix (delimiter,
# columns, date format), which is exactly what the form has to show.
REJECTED_FILE = "The file could not be read as a consumption series"


def _info(profile: consumption_reader.ConsumptionProfile) -> ConsumptionInfo:
    """One parsed profile, as the study response reports a consumption."""
    return ConsumptionInfo(
        annual_kwh=profile.annual_kwh,
        source=profile.source,
        monthly_kwh=profile.monthly_kwh,
        daily_kwh=profile.daily_kwh,
        detected_unit=profile.detected_unit,
        step_minutes=profile.step_minutes,
        days_covered=profile.days_covered,
        period_start=profile.period_start.isoformat() if profile.period_start else None,
        period_end=profile.period_end.isoformat() if profile.period_end else None,
        hc_window=profile.hc_window,
        warnings=profile.warnings,
    )


@router.post(
    "/analyse",
    operation_id="consumption_analyse",
    summary="Read a meter export into one year of consumption",
    responses={422: {"description": REJECTED_FILE}},
)
def consumption_analyse(
    payload: Annotated[ConsumptionAnalyseRequest, Body()],
) -> ConsumptionAnalyseResponse:
    """Parse a Linky or Enedis export — or any hourly, daily or cumulative file — into the study
    year's hourly consumption, and report what had to be guessed.

    The values are normalised onto the year, so the chart is directly comparable to a production
    curve. `warnings` is never empty when the file covered less than a year or the unit was inferred:
    the form asks the user to confirm those.

    Deliberately a `def`: parsing a year of readings is CPU work, and FastAPI runs it in the
    threadpool instead of blocking the event loop.
    """
    try:
        profile = consumption_reader.parse_csv(
            payload.csv_text,
            year=payload.year if payload.year is not None else DEFAULT_YEAR,
            latitude=payload.location.latitude,
            longitude=payload.location.longitude,
            unit=payload.csv_unit,
            annual_kwh=payload.annual_kwh,
            locale=payload.locale,
            has_header=payload.csv_has_header,
        )
    except consumption_reader.ConsumptionError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return ConsumptionAnalyseResponse(consumption=_info(profile))
