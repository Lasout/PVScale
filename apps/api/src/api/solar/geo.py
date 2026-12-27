"""Address search and reverse geocoding.

The user's location is the one thing the app cannot guess, and typing coordinates is a poor first
impression. `api-adresse` (the French state's address base, no key, no quota worth worrying about)
answers for France; OpenStreetMap's Nominatim covers everywhere else. Both are proxied through this
API rather than called from the browser, so one place controls the timeout, the user agent and the
session cache.
"""

from __future__ import annotations

import httpx

from api.solar.models import LocationHit

ADRESSE_BASE = "https://api-adresse.data.gouv.fr"
NOMINATIM_BASE = "https://nominatim.openstreetmap.org"
USER_AGENT = "PVScale/1.0 (Mistral Apps solar sizing)"
TIMEOUT_SECONDS = 8.0
_CACHE_LIMIT = 256
_SEARCH_CACHE: dict[tuple, list[LocationHit]] = {}
_REVERSE_CACHE: dict[tuple, LocationHit | None] = {}


def _remember(cache: dict, key: tuple, value):
    if len(cache) >= _CACHE_LIMIT:
        cache.pop(next(iter(cache)))
    cache[key] = value
    return value


async def _adresse(client: httpx.AsyncClient, query: str, limit: int) -> list[LocationHit]:
    response = await client.get(f"{ADRESSE_BASE}/search/", params={"q": query, "limit": limit})
    if response.status_code != 200:
        return []
    hits: list[LocationHit] = []
    for feature in response.json().get("features", []):
        properties = feature.get("properties") or {}
        coordinates = (feature.get("geometry") or {}).get("coordinates") or []
        if len(coordinates) != 2:
            continue
        hits.append(
            LocationHit(
                label=str(properties.get("label") or query),
                city=properties.get("city"),
                postcode=properties.get("postcode"),
                longitude=float(coordinates[0]),
                latitude=float(coordinates[1]),
                score=float(properties["score"]) if isinstance(properties.get("score"), (int, float)) else None,
                source="api-adresse",
            )
        )
    return hits


async def _nominatim(client: httpx.AsyncClient, query: str, limit: int) -> list[LocationHit]:
    response = await client.get(
        f"{NOMINATIM_BASE}/search",
        params={"q": query, "format": "jsonv2", "limit": limit, "addressdetails": 0},
    )
    if response.status_code != 200:
        return []
    hits: list[LocationHit] = []
    for entry in response.json():
        try:
            hits.append(
                LocationHit(
                    label=str(entry.get("display_name") or query),
                    latitude=float(entry["lat"]),
                    longitude=float(entry["lon"]),
                    source="nominatim",
                )
            )
        except (KeyError, TypeError, ValueError):
            continue
    return hits


async def search(query: str, *, limit: int = 5) -> list[LocationHit]:
    """Address or city search, French base first, worldwide second."""
    cleaned = query.strip()
    if len(cleaned) < 3:
        return []
    key = (cleaned.lower(), limit)
    if key in _SEARCH_CACHE:
        return _SEARCH_CACHE[key]

    hits: list[LocationHit] = []
    async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS, headers={"User-Agent": USER_AGENT}) as client:
        try:
            hits = await _adresse(client, cleaned, limit)
        except httpx.HTTPError:
            hits = []
        if not hits:
            try:
                hits = await _nominatim(client, cleaned, limit)
            except httpx.HTTPError:
                hits = []
    return _remember(_SEARCH_CACHE, key, hits)


async def reverse(latitude: float, longitude: float) -> LocationHit | None:
    """The address of a point, for the geolocation button."""
    key = (round(latitude, 4), round(longitude, 4))
    if key in _REVERSE_CACHE:
        return _REVERSE_CACHE[key]

    hit: LocationHit | None = None
    async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS, headers={"User-Agent": USER_AGENT}) as client:
        try:
            response = await client.get(
                f"{ADRESSE_BASE}/reverse/", params={"lat": latitude, "lon": longitude}
            )
            features = response.json().get("features", []) if response.status_code == 200 else []
            if features:
                properties = features[0].get("properties") or {}
                hit = LocationHit(
                    label=str(properties.get("label") or f"{latitude:.4f}, {longitude:.4f}"),
                    city=properties.get("city"),
                    postcode=properties.get("postcode"),
                    latitude=latitude,
                    longitude=longitude,
                    source="api-adresse",
                )
        except (httpx.HTTPError, ValueError):
            hit = None
        if hit is None:
            try:
                response = await client.get(
                    f"{NOMINATIM_BASE}/reverse",
                    params={"lat": latitude, "lon": longitude, "format": "jsonv2"},
                )
                if response.status_code == 200:
                    payload = response.json()
                    hit = LocationHit(
                        label=str(payload.get("display_name") or f"{latitude:.4f}, {longitude:.4f}"),
                        latitude=latitude,
                        longitude=longitude,
                        source="nominatim",
                    )
            except (httpx.HTTPError, ValueError):
                hit = None

    return _remember(_REVERSE_CACHE, key, hit)
