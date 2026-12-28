"""The European Commission PVGIS API client.

`seriescalc` returns one year of hourly PV power for a plane of a given tilt and azimuth. It must be
called server-side — PVGIS rejects cross-origin browser requests — which is one reason this app has a
backend at all. Two details drive the code below: the timestamps are UTC with a satellite-scanning
minute offset (`20190101:0010`, never `:00`), and the host answers a 302 to a maintenance page when
it is closed, so a missing `Content-Type` is an outage, not an empty year.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import UTC, datetime

import httpx

from api.solar.timeseries import hours_in_year, slot_index

BASE_URL = "https://re.jrc.ec.europa.eu/api/v5_3"
ENDPOINT = f"{BASE_URL}/seriescalc"
DEFAULT_DATABASE = "PVGIS-SARAH3"
# SARAH3 and ERA5 both cover 2005-2023; a single pinned year keeps the answer to one request and
# about 400 KB, instead of nineteen years of hourly rows.
DEFAULT_YEAR = 2021
MIN_YEAR, MAX_YEAR = 2005, 2023
REQUEST_TIMEOUT_SECONDS = 25.0
USER_AGENT = "PVScale/1.0 (Mistral Apps; solar sizing study)"

_CACHE: dict[tuple, "PvgisSeries"] = {}
_CACHE_LIMIT = 96


class PvgisUnavailable(RuntimeError):
    """PVGIS did not answer with a usable series.

    `reason` is the French sentence an operator reads in the logs; `code` names the failure, so the
    study can say it in the reader's own language without matching on prose. A code the message
    catalog does not know falls back to `reason`.
    """

    def __init__(self, reason: str, *, code: str = "error", detail: str | None = None) -> None:
        super().__init__(reason)
        self.reason = reason
        self.code = code
        self.detail = detail


@dataclass
class PvgisSeries:
    hourly_kwh_per_kwp: list[float]
    hourly_temperature: list[float]
    year: int
    tilt: float
    azimuth: float
    database: str
    optimal_angles: bool = False
    warnings: list[str] = field(default_factory=list)


def cache_key(
    latitude: float, longitude: float, tilt: float | None, azimuth: float, year: int, losses: float, mounting: str
) -> tuple:
    return (
        round(latitude, 3),
        round(longitude, 3),
        None if tilt is None else round(tilt, 1),
        round(azimuth, 1),
        year,
        round(losses, 1),
        mounting,
    )


def _parameters(
    *,
    latitude: float,
    longitude: float,
    tilt: float | None,
    azimuth: float,
    year: int,
    losses: float,
    mounting: str,
) -> dict[str, str | float | int]:
    params: dict[str, str | float | int] = {
        "lat": round(latitude, 4),
        "lon": round(longitude, 4),
        "startyear": year,
        "endyear": year,
        "pvcalculation": 1,
        # One kWp here, then the study scales linearly: production is linear in peak power, so one
        # request answers every size in the sizing grid.
        "peakpower": 1,
        "loss": round(losses, 1),
        "mountingplace": mounting,
        "pvtechchoice": "crystSi",
        "components": 0,
        "trackingtype": 0,
        "usehorizon": 1,
        "outputformat": "json",
    }
    if tilt is None:
        # Let PVGIS find the best plane for the year; it echoes the angles it used in `inputs`.
        params["optimalangles"] = 1
    else:
        params["angle"] = round(tilt, 1)
        params["aspect"] = round(azimuth, 1)
    return params


def _parse_hourly(payload: dict, *, offset_hours: float, requested_year: int) -> PvgisSeries:
    outputs = payload.get("outputs") if isinstance(payload, dict) else None
    hourly = outputs.get("hourly") if isinstance(outputs, dict) else None
    if not isinstance(hourly, list) or not hourly:
        raise PvgisUnavailable(
            "La réponse de PVGIS ne contient pas de série horaire.",
            code="no_series",
            detail=json.dumps(payload)[:400],
        )

    records: list[tuple[datetime, float, float]] = []
    for row in hourly:
        if not isinstance(row, dict):
            continue
        raw_time = row.get("time")
        if not isinstance(raw_time, str):
            continue
        try:
            stamp = datetime.strptime(raw_time, "%Y%m%d:%H%M").replace(tzinfo=UTC)
        except ValueError:
            continue
        # A `null`, a string or a missing key is a hole, not an exception: the study still has a
        # fallback to run, and a 500 here would hide it.
        try:
            power = float(row["P"])
        except (KeyError, TypeError, ValueError):
            continue
        try:
            temperature = float(row["T2m"])
        except (KeyError, TypeError, ValueError):
            temperature = 0.0
        records.append((stamp, power, temperature))
    if not records:
        raise PvgisUnavailable("La série horaire de PVGIS est illisible.", code="unreadable")

    # The database may not cover the year asked for; PVGIS then answers with the nearest one. Take
    # the year the data is actually in, and report it rather than mislabel the study.
    actual_year = records[len(records) // 2][0].astimezone(UTC).year
    values = [0.0] * hours_in_year(actual_year)
    temperatures = [0.0] * hours_in_year(actual_year)
    seen = [False] * hours_in_year(actual_year)
    for stamp, power, temperature in records:
        slot = slot_index(stamp, actual_year, offset_hours)
        if slot is None:
            continue
        values[slot] = round(power / 1000.0, 5)
        temperatures[slot] = temperature
        seen[slot] = True

    warnings: list[str] = []
    # The first slot of the year can never be filled: a request over a UTC calendar year covers
    # 01:00 to 00:00 in a UTC+1 site. That is a boundary, not a gap, so it is not reported.
    holes = [index for index, flag in enumerate(seen) if not flag]
    if any(0 < index < len(seen) - 1 for index in holes):
        warnings.append(
            f"PVGIS a laissé {len(holes)} heures vides : elles comptent pour zéro production."
        )
    if actual_year != requested_year:
        warnings.append(
            f"L'année {requested_year} n'est pas couverte par PVGIS ; la série de {actual_year} a été utilisée."
        )

    inputs = payload.get("inputs") if isinstance(payload, dict) else None
    inputs = inputs if isinstance(inputs, dict) else {}
    mounting = inputs.get("mounting_system")
    mounting = mounting if isinstance(mounting, dict) else {}
    angles = mounting.get("fixed") or mounting.get("inclined_axis") or {}
    angles = angles if isinstance(angles, dict) else {}
    slope = angles.get("slope")
    slope = slope if isinstance(slope, dict) else {}
    azimuth_block = angles.get("azimuth")
    azimuth_block = azimuth_block if isinstance(azimuth_block, dict) else {}
    tilt_value = slope.get("value")
    azimuth_value = azimuth_block.get("value")
    meteo = inputs.get("meteo_data")
    meteo = meteo if isinstance(meteo, dict) else {}

    return PvgisSeries(
        hourly_kwh_per_kwp=values,
        hourly_temperature=temperatures,
        year=actual_year,
        tilt=float(tilt_value) if isinstance(tilt_value, (int, float)) else 0.0,
        azimuth=float(azimuth_value) if isinstance(azimuth_value, (int, float)) else 0.0,
        database=str(meteo.get("radiation_db") or DEFAULT_DATABASE),
        optimal_angles=bool(slope.get("optimal")) and isinstance(tilt_value, (int, float)),
        warnings=warnings,
    )


async def fetch_series(
    *,
    latitude: float,
    longitude: float,
    tilt: float | None,
    azimuth: float,
    year: int,
    offset_hours: float,
    losses: float = 14.0,
    mounting: str = "free",
) -> PvgisSeries:
    """One year of hourly PV energy for 1 kWp, from PVGIS."""
    key = cache_key(latitude, longitude, tilt, azimuth, year, losses, mounting)
    cached = _CACHE.get(key)
    if cached is not None:
        return cached

    params = _parameters(
        latitude=latitude,
        longitude=longitude,
        tilt=tilt,
        azimuth=azimuth,
        year=year,
        losses=losses,
        mounting=mounting,
    )
    try:
        async with httpx.AsyncClient(
            timeout=REQUEST_TIMEOUT_SECONDS, follow_redirects=False, headers={"User-Agent": USER_AGENT}
        ) as client:
            response = await client.get(ENDPOINT, params=params)
    except httpx.HTTPError as error:
        raise PvgisUnavailable(
            "PVGIS est injoignable depuis ce serveur.",
            code="unreachable",
            detail=str(error),
        ) from error

    content_type = response.headers.get("content-type", "")
    if response.status_code in {301, 302, 303, 307, 308}:
        raise PvgisUnavailable(
            "PVGIS est en maintenance : le service redirige vers sa page d'indisponibilité.",
            code="maintenance",
            detail=response.headers.get("location", ""),
        )
    if response.status_code == 429:
        raise PvgisUnavailable(
            "PVGIS limite le débit (30 requêtes/s) : réessayez dans un instant.", code="throttled"
        )
    if response.status_code == 529:
        raise PvgisUnavailable("PVGIS est surchargé : réessayez dans un instant.", code="overloaded")
    if response.status_code != 200 or "json" not in content_type:
        detail = response.text[:400]
        try:
            body = response.json()
            detail = str(body.get("message") or body.get("error") or detail)
        except ValueError:
            pass
        raise PvgisUnavailable(
            f"PVGIS a refusé la requête (HTTP {response.status_code}).",
            code="refused",
            detail=detail,
        )

    try:
        payload = response.json()
    except ValueError as error:
        raise PvgisUnavailable("PVGIS a répondu autre chose que du JSON.", detail=str(error)) from error

    series = _parse_hourly(payload, offset_hours=offset_hours, requested_year=year)
    if len(_CACHE) >= _CACHE_LIMIT:
        _CACHE.pop(next(iter(_CACHE)))
    _CACHE[key] = series
    return series


def clear_cache() -> None:
    """Tests and the manual refresh use this; the cache is otherwise bounded by `_CACHE_LIMIT`."""
    _CACHE.clear()
