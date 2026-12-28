"""An electricity export turned into one year of hourly kWh.

Meter exports are wildly inconsistent: Enedis ships semicolon-separated files with a decimal comma
and an ISO timestamp per row, Linky's own app exports daily kWh or a running index, a home
automation tool writes watts every 15 minutes. Rather than one parser per provider, this module
sniffs the shape of the file — delimiter, header, which column is the clock and which the value,
what unit the value is in — and normalises the result onto the study year's hourly grid. Anything it
had to guess is reported back in `warnings` so the UI can ask the user to confirm.

The file may cover another year than the weather does: production comes from a PVGIS year (2021,
say) while the meter export is 2025. Rows are therefore bucketed by their calendar key — month, day,
hour — and the study year is filled from those buckets, which keeps the seasonality and the daily
shape of the household across the change of year.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from statistics import median

from api.solar import messages

from api.solar.timeseries import (
    civil_offset_hours,
    site_offset_hours,
    utc_slot,
)

DELIMITERS = (";", ",", "\t", "|")

# The average French household's 24-hour shape, used only to spread a daily total over its hours.
# Normalised at import so it always sums to 1.
DAILY_SHAPE_RAW = (
    0.0326, 0.0295, 0.0278, 0.0268, 0.0279, 0.0321, 0.0390, 0.0453,
    0.0475, 0.0455, 0.0435, 0.0430, 0.0452, 0.0443, 0.0424, 0.0420,
    0.0440, 0.0497, 0.0554, 0.0578, 0.0548, 0.0493, 0.0430, 0.0360,
)
DAILY_SHAPE = tuple(value / sum(DAILY_SHAPE_RAW) for value in DAILY_SHAPE_RAW)

DATE_KEYS = ("horodat", "date", "jour", "time", "periode")
TIME_KEYS = ("heure", "hour")
# Ranked: an export that carries both "Consommation (kWh)" and "Index" is read as energy, taking the
# index only when there is nothing better. The rank breaks the tie the file's column order creates.
VALUE_KEYS = {
    "consommation": 4,
    "conso": 4,
    "energie": 4,
    "valeur": 3,
    "value": 3,
    "puissance": 2,
    "power": 2,
    "kwh": 2,
    "wh": 2,
    "index": 1,
    "cumul": 1,
    "compteur": 1,
}
INDEX_KEYS = ("index", "cumul", "compteur")
NUMBER = re.compile(r"-?\d+(?:[ .\u202f]\d{3})*(?:[.,]\d+)?|-?\d+(?:[.,]\d+)?")

UNITS = ("auto", "w", "kw", "wh", "kwh_step", "kwh_index")
UNIT_LABELS = {
    "w": "puissance moyenne en W",
    "kw": "puissance moyenne en kW",
    "wh": "énergie en Wh par pas",
    "kwh_step": "énergie en kWh par pas",
    "kwh_index": "index de compteur cumulé en kWh",
}
DEFAULT_ANNUAL_KWH = 4500.0


class ConsumptionError(ValueError):
    """The file could not be read as a consumption series."""


@dataclass
class ConsumptionProfile:
    """One year of hourly consumption, and how it was obtained."""

    values: list[float]
    year: int
    source: str
    annual_kwh: float
    monthly_kwh: list[float]
    daily_kwh: list[float]
    detected_unit: str = "auto"
    step_minutes: int = 60
    period_start: datetime | None = None
    period_end: datetime | None = None
    days_covered: int = 0
    hc_window: tuple[int, int] | None = None
    warnings: list[str] = field(default_factory=list)
    rows_read: int = 0


def _fold(text: str) -> str:
    """Lower-case, accent-free, for matching headers."""
    return "".join(char for char in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(char) != "Mn")


def _sniff_delimiter(lines: list[str]) -> str:
    best, best_score = ";", -1.0
    for delimiter in DELIMITERS:
        counts = [line.count(delimiter) for line in lines[:40] if line.strip()]
        if not counts or max(counts) == 0:
            continue
        score = sum(1 for count in counts if count == counts[0]) / len(counts)
        if score > best_score:
            best, best_score = delimiter, score
    return best


def _cells(line: str, delimiter: str) -> list[str]:
    return [cell.strip().strip('"').strip("'") for cell in line.split(delimiter)]


def _parse_number(text: str) -> float | None:
    cleaned = text.strip().strip('"').replace("\u202f", "").replace("\xa0", "")
    if not cleaned or cleaned in {"-", "—"}:
        return None
    match = NUMBER.search(cleaned)
    if match is None:
        return None
    raw = match.group(0).replace(" ", "").replace("\u202f", "")
    if raw.count(",") == 1 and raw.count(".") >= 1:
        raw = raw.replace(".", "").replace(",", ".")
    elif raw.count(",") == 1:
        raw = raw.replace(",", ".")
    else:
        raw = raw.replace(",", "")
    try:
        return float(raw)
    except ValueError:
        return None


def _is_datetime_cell(text: str) -> bool:
    from api.solar.timeseries import parse_timestamp

    return parse_timestamp(text) is not None


def _layout(raw_rows: list[list[str]]) -> tuple[list[str] | None, list[list[str]]]:
    """The header row, and the data rows after it, ignoring any preamble above them.

    A RÉSÉDA export opens with a title line — `;;BASE Base;BASE Base;;;;` — before its real header.
    Treating the first line as the header made every such file unreadable, so the split is decided by
    where the readings start: the first row whose clock column parses as a date, and the row just
    above it if that row names fields.
    """
    # A year of half-hourly readings is 17 520 rows, and probing every cell for a date costs more
    # than the parse itself: the layout is a property of the file's first lines, so it is read from a
    # sample of them.
    sample = raw_rows[:60]
    width = max(len(row) for row in raw_rows)
    scores = [
        sum(1 for row in sample if index < len(row) and _is_datetime_cell(row[index]))
        for index in range(width)
    ]
    best = max(scores) if scores else 0
    if best == 0:
        first = raw_rows[0]
        looks_named = any(any(char.isalpha() for char in cell) for cell in first) and not any(
            _parse_number(cell) is not None for cell in first
        )
        return (first if looks_named else None), (raw_rows[1:] if looks_named else raw_rows)

    clock = scores.index(best)
    start = next(
        index
        for index, row in enumerate(raw_rows)
        if clock < len(row) and _is_datetime_cell(row[clock])
    )
    if start == 0:
        return None, raw_rows
    candidate = raw_rows[start - 1]
    named = any(any(char.isalpha() for char in cell) for cell in candidate)
    dated = any(_is_datetime_cell(cell) for cell in candidate)
    if named and not dated:
        return candidate, raw_rows[start:]
    return None, raw_rows[start:]


def _find_columns(header: list[str] | None, rows: list[list[str]]) -> tuple[int, int | None, int]:
    """The clock column, its optional hour companion, and the value column."""
    width = max(len(row) for row in rows)
    date_col: int | None = None
    time_col: int | None = None
    value_col: int | None = None

    if header is not None:
        folded = [_fold(cell) for cell in header]
        for index, name in enumerate(folded):
            if date_col is None and any(key in name for key in DATE_KEYS):
                date_col = index
        for index, name in enumerate(folded):
            if any(key in name for key in TIME_KEYS) and "horodat" not in name:
                time_col = index
        ranked: list[tuple[int, int]] = []
        for index, name in enumerate(folded):
            if index in {date_col, time_col}:
                continue
            rank = max((weight for key, weight in VALUE_KEYS.items() if key in name), default=0)
            if rank > 0:
                ranked.append((rank, index))
        if ranked:
            value_col = max(ranked, key=lambda entry: (entry[0], -entry[1]))[1]

    if date_col is None:
        scores = [
            sum(1 for row in rows if index < len(row) and _is_datetime_cell(row[index]))
            for index in range(width)
        ]
        date_col = max(range(width), key=lambda index: scores[index]) if max(scores) > 0 else 0

    if value_col is None:
        best_score, best_index = -1.0, None
        for index in range(width):
            if index == date_col:
                continue
            numeric = sum(1 for row in rows if index < len(row) and _parse_number(row[index]) is not None)
            if not numeric:
                continue
            if numeric > best_score:
                best_score, best_index = float(numeric), index
        if best_index is None:
            raise ConsumptionError("Aucune colonne de consommation numérique n'a été trouvée dans le fichier.")
        value_col = best_index

    if time_col is None:
        # A separate hour column: the column whose cells are all HH:MM.
        for index in range(width):
            if index in {date_col, value_col}:
                continue
            cells = [row[index] for row in rows if index < len(row) and row[index]]
            if len(cells) >= 3 and all(_is_clock(cell) for cell in cells):
                time_col = index
                break

    return date_col, time_col, value_col


def _is_clock(text: str) -> bool:
    from api.solar.timeseries import parse_time_of_day

    return parse_time_of_day(text) is not None


def _unit_from_header(name: str) -> str | None:
    folded = _fold(name).replace(" ", "")
    if "kwh" in folded:
        return "kwh_index" if any(key in folded for key in INDEX_KEYS) else "kwh_step"
    if "kw" in folded or "kva" in folded:
        return "kw"
    if "wh" in folded:
        return "wh"
    if "w" in folded or "watt" in folded:
        return "w"
    return None


def _guess_unit(values: list[float], step_hours: float) -> str:
    peak = sorted(values)[int(len(values) * 0.95)] if values else 0.0
    if peak <= 0:
        return "kwh_step"
    if peak > 3000:
        return "w"
    if peak > 200:
        # A daily mean in watts is not a thing, so a daily export is energy whatever the magnitude.
        return "w" if step_hours <= 1.0 else "kwh_step"
    if peak > 1.0 and step_hours <= 1.0:
        return "kw"
    return "kwh_step"


def _energy_per_step(value: float, unit: str, step_hours: float) -> float:
    if unit == "w":
        return value / 1000.0 * step_hours
    if unit == "kw":
        return value * step_hours
    if unit == "wh":
        return value / 1000.0
    return value


def parse_csv(
    text: str,
    *,
    year: int,
    latitude: float,
    longitude: float,
    unit: str = "auto",
    annual_kwh: float | None = None,
    has_header: bool | None = None,
    locale: messages.Locale = messages.DEFAULT_LOCALE,
) -> ConsumptionProfile:
    """Read a consumption export into the study year's hourly grid.

    Errors are French — they name what to fix in the file, and the API's own refusals are French
    too — while the warnings the reader keeps are in `locale`.
    """
    if unit not in UNITS:
        raise ConsumptionError(f"Unité inconnue : {unit}")
    text = text.lstrip("\ufeff")
    if "\x00" in text[:400]:
        # A UTF-16 export read as bytes: every second character is a NUL. Nothing here can rescue it,
        # but the message should say so rather than "moins de trois valeurs".
        raise ConsumptionError(
            "Le fichier semble encodé en UTF-16 : enregistrez-le en UTF-8 ou en ISO-8859-1, ou "
            "rouvrez-le depuis votre espace client."
        )
    lines = [line for line in text.splitlines() if line.strip()]
    if len(lines) < 2:
        raise ConsumptionError("Le fichier ne contient pas assez de lignes.")

    delimiter = _sniff_delimiter(lines)
    raw_rows = [_cells(line, delimiter) for line in lines]
    if has_header is None:
        header, rows = _layout(raw_rows)
    elif has_header:
        header, rows = raw_rows[0], raw_rows[1:]
    else:
        header, rows = None, raw_rows
    if not rows:
        raise ConsumptionError("Le fichier ne contient aucune donnée.")

    date_col, time_col, value_col = _find_columns(header, rows)
    header_name = header[value_col] if header is not None and value_col < len(header) else ""

    from api.solar.timeseries import parse_clock, parse_timestamp

    samples: list[tuple[datetime, float]] = []
    for row in rows:
        if date_col >= len(row) or value_col >= len(row):
            continue
        timestamp = parse_timestamp(row[date_col])
        if timestamp is None:
            continue
        if time_col is not None and time_col < len(row):
            clock = parse_clock(row[time_col])
            if clock is not None:
                timestamp = timestamp.replace(hour=clock[0], minute=clock[1], second=clock[2])
        value = _parse_number(row[value_col])
        if value is None:
            continue
        samples.append((timestamp, value))

    if len(samples) < 3:
        raise ConsumptionError(
            "Moins de trois valeurs exploitables : vérifiez le séparateur, les colonnes et le format de date."
        )

    samples.sort(key=lambda sample: sample[0])
    stamps = [stamp for stamp, _ in samples]
    gaps = [
        (later.replace(tzinfo=None) - earlier.replace(tzinfo=None)).total_seconds() / 60.0
        for earlier, later in zip(stamps, stamps[1:], strict=False)
    ]
    positive_gaps = [gap for gap in gaps if gap > 0]
    step_minutes = max(1.0, median(positive_gaps)) if positive_gaps else 1440.0
    step_hours = step_minutes / 60.0

    raw_values = [value for _, value in samples]
    cumulative_hint = any(key in _fold(header_name) for key in INDEX_KEYS) or (
        all(later >= earlier for earlier, later in zip(raw_values, raw_values[1:], strict=False))
        and (max(raw_values) - min(raw_values)) > 5 * max(1.0, step_hours)
    )

    warnings: list[str] = []
    resolved = unit
    if unit == "auto":
        header_unit = _unit_from_header(header_name)
        resolved = header_unit or ("kwh_index" if cumulative_hint else _guess_unit(raw_values, step_hours))
        if header_unit is None:
            warnings.append(
                messages.say(
                    locale,
                    "consumption.unit_guessed",
                    unit=UNIT_LABELS[resolved],
                )
            )
    if resolved in {"kwh_step", "kwh_index"} and cumulative_hint and resolved != "kwh_step":
        resolved = "kwh_index"

    steps: list[tuple[datetime, float]] = []
    if resolved == "kwh_index":
        for (earlier_stamp, earlier), (later_stamp, later) in zip(samples, samples[1:], strict=False):
            delta = later - earlier
            if delta < 0:
                continue
            steps.append((later_stamp, delta))
    else:
        for stamp, value in samples:
            steps.append((stamp, _energy_per_step(value, resolved, step_hours)))

    if not steps:
        raise ConsumptionError("Le fichier ne contient aucune variation positive (index cumulé ?).")

    offset_hours = site_offset_hours(latitude, longitude)
    buckets, covered_keys = _bucket_energy(
        steps,
        step_minutes=step_minutes,
        latitude=latitude,
        longitude=longitude,
        offset_hours=offset_hours,
    )
    values, exact_share = _year_from_buckets(buckets, year)

    first, last = steps[0][0], steps[-1][0]
    # Whole days covered, counted inclusively: an export from 00:30 on the 1st to 23:30 on the 2nd
    # covers two days, not three.
    span_days = (last.replace(tzinfo=None) - first.replace(tzinfo=None)).total_seconds() / 86400
    observed_days = max(1, int(span_days // 1) + 1)
    observed_total = sum(energy for _, energy in steps)
    if annual_kwh is not None and annual_kwh > 0:
        target = annual_kwh
    elif observed_days < 300:
        target = observed_total * 365.0 / observed_days
        warnings.append(
            messages.say(
                locale,
                "consumption.repeated",
                days=observed_days,
                annual=messages.num(locale, target),
            )
        )
    else:
        target = observed_total
        # Only a full-year export can have real holes; a shorter one is extrapolated, and calling
        # its 364 absent days "missing hours" is noise on top of the warning that already says so.
        if exact_share < 0.95:
            warnings.append(messages.say(locale, "consumption.holes"))

    profile = _rescale(values, target)
    return ConsumptionProfile(
        values=profile,
        year=year,
        source="csv",
        annual_kwh=round(sum(profile), 1),
        monthly_kwh=_monthly(year, profile),
        daily_kwh=_daily(profile),
        detected_unit=resolved,
        step_minutes=int(round(step_minutes)),
        period_start=first,
        period_end=last,
        days_covered=observed_days,
        hc_window=detect_hc_window(profile, year),
        warnings=warnings,
        rows_read=len(samples),
    )


def _standard_moment(stamp: datetime, latitude: float, longitude: float, offset_hours: float) -> datetime:
    """The standard-time hour a meter reading belongs to, whatever its timestamp carried."""
    zone_offset = None if stamp.tzinfo is not None else civil_offset_hours(latitude, longitude, stamp)
    return utc_slot(stamp, offset_hours, zone_offset)


def _bucket_energy(
    steps: list[tuple[datetime, float]],
    *,
    step_minutes: float,
    latitude: float,
    longitude: float,
    offset_hours: float,
) -> tuple[dict[tuple[int, int, int], float], set[tuple[int, int, int]]]:
    """Sum each step's energy into (month, day, hour) buckets of the site's standard time."""
    buckets: dict[tuple[int, int, int], float] = {}
    for stamp, energy in steps:
        if energy <= 0:
            continue
        if step_minutes <= 60.5:
            # The middle of the step decides its hour: a reading stamped at 00:30, or at the end of
            # the half hour it covers, lands in hour 0 either way.
            midpoint = stamp - timedelta(minutes=step_minutes / 2.0)
            moment = _standard_moment(midpoint, latitude, longitude, offset_hours)
            key = (moment.month, moment.day, moment.hour)
            buckets[key] = buckets.get(key, 0.0) + energy
            continue
        if step_minutes >= 1380.0:
            # A daily export: the row is about the whole day it is dated, whichever end of the day
            # its timestamp marks. Spread it over that day's 24 hours with the national shape.
            day = _standard_moment(stamp, latitude, longitude, offset_hours)
            for hour in range(24):
                key = (day.month, day.day, hour)
                buckets[key] = buckets.get(key, 0.0) + energy * DAILY_SHAPE[hour]
            continue
        # A multi-hour step (an odd resolution): spread it over the hours it spans.
        end = _standard_moment(stamp, latitude, longitude, offset_hours)
        start = _standard_moment(
            stamp - timedelta(minutes=step_minutes), latitude, longitude, offset_hours
        )
        hours: list[datetime] = []
        cursor = min(start, end)
        while cursor <= max(start, end):
            hours.append(cursor)
            cursor += timedelta(hours=1)
        if not hours:
            continue
        weights = [DAILY_SHAPE[hour.hour] for hour in hours]
        total_weight = sum(weights) or 1.0
        for hour, weight in zip(hours, weights, strict=False):
            key = (hour.month, hour.day, hour.hour)
            buckets[key] = buckets.get(key, 0.0) + energy * weight / total_weight
    return buckets, set(buckets)


def _year_from_buckets(
    buckets: dict[tuple[int, int, int], float], year: int
) -> tuple[list[float], float]:
    """Fill the study year from calendar-keyed buckets, with two levels of fallback."""
    from api.solar.timeseries import grid

    slots = grid(year)
    month_hour: dict[tuple[int, int], list[float]] = {}
    hour_only: dict[int, list[float]] = {}
    for (month, _day, hour), value in buckets.items():
        month_hour.setdefault((month, hour), []).append(value)
        hour_only.setdefault(hour, []).append(value)
    month_hour_mean = {key: sum(items) / len(items) for key, items in month_hour.items()}
    hour_mean = {key: sum(items) / len(items) for key, items in hour_only.items()}
    overall = sum(buckets.values()) / len(buckets) if buckets else 0.0

    values: list[float] = []
    exact = 0
    for slot in slots:
        key = (slot.month, slot.day, slot.hour)
        if key in buckets:
            values.append(buckets[key])
            exact += 1
            continue
        fallback = month_hour_mean.get((slot.month, slot.hour))
        if fallback is None:
            fallback = hour_mean.get(slot.hour, overall)
        values.append(fallback)
    return values, exact / len(slots)


def _rescale(values: list[float], target_annual_kwh: float) -> list[float]:
    total = sum(values)
    if total <= 0 or target_annual_kwh <= 0:
        raise ConsumptionError("La consommation annuelle déduite du fichier est nulle.")
    factor = target_annual_kwh / total
    return [round(value * factor, 5) for value in values]


def _monthly(year: int, values: list[float]) -> list[float]:
    from api.solar.timeseries import monthly_sums

    return monthly_sums(year, values)


def _daily(values: list[float]) -> list[float]:
    return [round(sum(values[hour::24]) / max(1, len(values[hour::24])), 4) for hour in range(24)]


def detect_hc_window(values: list[float], year: int) -> tuple[int, int] | None:
    """The eight consecutive hours with the lowest load, as `(start_hour, end_hour)`.

    Enedis sets the Heures Creuses window per connection point; a meter that already has the option
    shows it as the quietest block of the day. Returns `None` when no block clearly stands out.
    """
    hourly = [0.0] * 24
    for index, value in enumerate(values):
        hourly[index % 24] += value
    mean = sum(hourly) / 24.0
    if mean <= 0:
        return None
    best_start, best_score = 0, float("inf")
    for start in range(24):
        score = sum(hourly[(start + offset) % 24] for offset in range(8)) / 8.0
        if score < best_score:
            best_start, best_score = start, score
    if best_score > mean * 0.95:
        return None
    return best_start, (best_start + 8) % 24


def synthetic_profile(
    annual_kwh: float,
    *,
    year: int,
    electric_heating: bool = False,
    work_from_home: bool = False,
    night_water_heater: bool = False,
    occupants: int = 2,
) -> ConsumptionProfile:
    """A plausible French household profile, for a user with no export to hand.

    A base load per occupant, an evening peak, a winter heating bump when the home is electrically
    heated, and an optional water heater at night. Normalised to `annual_kwh` exactly, so the numbers
    a user typed are the numbers the study uses.
    """
    from api.solar.timeseries import grid

    slots = grid(year)
    values: list[float] = []
    for slot in slots:
        hour = slot.hour
        month = slot.month
        winter = 0.0
        if month in (11, 12, 1, 2, 3):
            winter = 1.0
        elif month in (4, 10):
            winter = 0.55
        elif month in (5, 9):
            winter = 0.2

        base = 0.55 * DAILY_SHAPE[hour]
        evening = 0.30 / 5.0 if 18 <= hour <= 22 else 0.0
        morning = 0.12 / 4.0 if 6 <= hour <= 9 else 0.0
        daytime = 0.22 / 9.0 if work_from_home and 9 <= hour <= 17 and slot.weekday() < 5 else 0.0
        heating = 0.0
        if electric_heating:
            comfort = 0.012 + 0.020 * (1.0 if 6 <= hour <= 9 or 17 <= hour <= 22 else 0.0)
            heating = comfort * winter
        water = 0.06 / 5.0 if night_water_heater and 2 <= hour <= 6 else 0.0
        values.append((base + evening + morning + daytime + heating + water) * max(1, occupants) / 2.0)

    profile = _rescale(values, annual_kwh)
    return ConsumptionProfile(
        values=profile,
        year=year,
        source="profile",
        annual_kwh=round(sum(profile), 1),
        monthly_kwh=_monthly(year, profile),
        daily_kwh=_daily(profile),
        detected_unit="kwh_step",
        step_minutes=60,
        days_covered=365,
        hc_window=detect_hc_window(profile, year),
        warnings=[],
    )


def flat_profile(annual_kwh: float, year: int) -> ConsumptionProfile:
    """The same amount every hour: the honest default when nothing else is known."""
    from api.solar.timeseries import hours_in_year

    values = [annual_kwh / hours_in_year(year)] * hours_in_year(year)
    return ConsumptionProfile(
        values=values,
        year=year,
        source="annual",
        annual_kwh=annual_kwh,
        monthly_kwh=_monthly(year, values),
        daily_kwh=_daily(values),
        days_covered=365,
        hc_window=None,
    )
