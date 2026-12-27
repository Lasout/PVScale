"""The regulated tariff grid, so the form can draw its option, power and Heures Creuses pickers.

The numbers themselves live in :mod:`api.solar.tariffs`, next to the CRE deliberation they come from;
this module only serves them. The catalog is a nested structure that changes shape when a new grid
does (a Tempo colour, a new kVA band), so it is returned as a plain mapping with its `effective_date`
and its sources: the web app renders whatever the catalog carries instead of a typed copy per
version.
"""

from typing import Any

from fastapi import APIRouter

from api.solar import tariffs as tariff_grid

# The tree mounts this module at `/api/tariffs` (`internal` names no URL segment).
router = APIRouter(tags=["tariffs"])


@router.get("", operation_id="tariffs", summary="The regulated French tariffs in force")
async def tariffs() -> dict[str, Any]:
    """The grid the study prices against: the effective date, the CRE sources, the injection
    tariff, the market cost hints, the Heures Creuses presets and, per option, its kVA choices,
    its yearly subscription and its energy prices.

    Served untyped on purpose: a catalog is data whose shape follows each revision, and the UI
    reads the fields it needs.
    """
    return tariff_grid.catalog()
