"""Address lookup for the study form's location field.

Two directions, both answered by :mod:`api.solar.geo`: a typed address or city becomes candidate
coordinates, and the browser's geolocation becomes the address to show. Nothing is cached here; the
domain module already does, so a form the user retypes costs no upstream call.
"""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from api.solar import geo
from api.solar.models import LocationHit, LocationSearchResponse

# The tree mounts this module at `/api/location`.
router = APIRouter(tags=["location"])

# The user sees this text in the form, so it says what they can do about it.
NO_ADDRESS_FOUND = "Aucune adresse n'a été trouvée pour ce point. Déplacez le repère ou saisissez une ville."


@router.get("/search", operation_id="location_search", summary="Search a French address or city")
async def location_search(
    q: Annotated[
        str,
        Query(min_length=1, max_length=200, description="Adresse ou ville recherchée (3 caractères au moins)."),
    ],
    limit: Annotated[int, Query(ge=1, le=10, description="Nombre de résultats souhaités.")] = 5,
) -> LocationSearchResponse:
    """Candidate coordinates for a typed address, the French address base first and the worldwide
    one second.

    An empty `results` is a normal answer, not an error: the query may just be too short, or no
    base may know it yet.
    """
    return LocationSearchResponse(results=await geo.search(q, limit=limit))


@router.get(
    "/reverse",
    operation_id="location_reverse",
    summary="The address of a coordinate, for the geolocation button",
    responses={404: {"description": "No address is known at this point"}},
)
async def location_reverse(
    lat: Annotated[float, Query(ge=-90.0, le=90.0, description="Latitude du point, en degrés décimaux.")],
    lon: Annotated[float, Query(ge=-180.0, le=180.0, description="Longitude du point, en degrés décimaux.")],
) -> LocationHit:
    """The address of a point, with the coordinates the caller sent.

    404 when no base knows the point: the caller keeps the coordinates it already has and lets the
    user label them, so a missing address is not a failed lookup.
    """
    hit = await geo.reverse(lat, lon)
    if hit is None:
        raise HTTPException(status_code=404, detail=NO_ADDRESS_FOUND)
    return hit
