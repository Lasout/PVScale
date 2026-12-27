"""The one year grid everything else indexes into.

A study spans a single calendar year of 8760 hourly slots (8784 in a leap year). That grid is
expressed in the site's *standard* offset — UTC+1 in mainland France — never in local civil time:
daylight saving makes two hours share a local label in autumn and leaves one missing in spring, so a
"local hour" grid would either drop an hour of consumption or double one. Standard time is a
bijection with UTC, so every instant lands in exactly one slot, whether it came from PVGIS (UTC
timestamps) or from a meter export (local timestamps with or without an offset).
"""

from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta, timezone

# Metropolitan France, where the regulated tariffs of this app apply.
FRANCE_BOUNDS = (41.0, 51.5, -5.5, 9.9)  # south, north, west, east

# The winter offset of mainland France. Corsica uses the same; the overseas territories do not, so
# `site_offset_hours` falls back to the longitude estimate there.
FRANCE_STANDARD_OFFSET_HOURS = 1.0

_DATE_FORMATS = (
    "%Y-%m-%dT%H:%M:%S",
    "%Y-%m-%dT%H:%M",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d %H:%M",
    "%Y-%m-%d",
    "%d/%m/%Y %H:%M:%S",
    "%d/%m/%Y %H:%M",
    "%d/%m/%Y",
    "%d-%m-%Y %H:%M:%S",
    "%d-%m-%Y %H:%M",
    "%d-%m-%Y",
    "%d/%m/%y %H:%M",
    "%d/%m/%y",
    "%Y/%m/%d %H:%M:%S",
    "%Y/%m/%d %H:%M",
    "%Y/%m/%d",
    "%m/%d/%Y %H:%M",
    "%m/%d/%Y",
)

_OFFSET = re.compile(r"(?:([+-])(\d{2}):?(\d{2})|Z)$")
_TIME_ONLY = re.compile(r"^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$")


def in_france(latitude: float, longitude: float) -> bool:
    south, north, west, east = FRANCE_BOUNDS
    return south <= latitude <= north and west <= longitude <= east


def site_offset_hours(latitude: float, longitude: float) -> float:
    """The site's UTC offset in winter, in hours.

    A whole number: France is UTC+1, and anywhere else a 15°-wide band around the longitude is the
    closest thing to a civil offset without a timezone database.
    """
    if in_france(latitude, longitude):
        return FRANCE_STANDARD_OFFSET_HOURS
    return float(round(longitude / 15.0))


def site_timezone(latitude: float, longitude: float) -> timezone:
    return timezone(timedelta(hours=site_offset_hours(latitude, longitude)))


def hours_in_year(year: int) -> int:
    return 8784 if year % 4 == 0 and (year % 100 != 0 or year % 400 == 0) else 8760


def parse_timestamp(text: str) -> datetime | None:
    """A meter export's timestamp, as an aware datetime when it carries an offset.

    Naive values (the common case: a French export writes local civil time with no offset) are left
    naive and read as site standard time, which is what the caller assumes.
    """
    cleaned = text.strip().strip('"').strip("'")
    if not cleaned:
        return None

    match = _OFFSET.search(cleaned)
    offset: timezone | None = None
    body = cleaned
    # A trailing `±HHMM` is only an offset after a time: `01-01-2026` ends with `-2026`, which the
    # pattern happily reads as UTC-20:26 and turns every `dd-mm-yyyy` date into an unparseable one.
    if match and ":" in cleaned[: match.start()]:
        sign, hours, minutes = match.groups()[:3]
        if hours is None:
            offset = UTC
        else:
            delta = timedelta(hours=int(hours), minutes=int(minutes))
            offset = timezone(-delta if sign == "-" else delta)
        body = cleaned[: match.start()].strip().rstrip("Z").strip()

    for fmt in _DATE_FORMATS:
        try:
            parsed = datetime.strptime(body, fmt)
        except ValueError:
            continue
        return parsed.replace(tzinfo=offset) if offset is not None else parsed
    return None


def parse_clock(text: str) -> tuple[int, int, int] | None:
    """The `HH:MM[:SS]` a clock cell holds, or `None` when it is not one.

    Minutes matter: a half-hourly export carries two rows per hour, and collapsing them to the hour
    both hides the real step from the parser and merges two different readings into one.
    """
    match = _TIME_ONLY.match(text.strip().strip('"'))
    if match is None:
        return None
    hour = int(match.group(1))
    minute = int(match.group(2))
    second = int(match.group(3) or 0)
    if not (0 <= hour <= 23 and 0 <= minute <= 59 and 0 <= second <= 59):
        return None
    return hour, minute, second


def parse_time_of_day(text: str) -> int | None:
    """The hour of a `HH:MM[:SS]` cell, or `None` when it is not one."""
    clock = parse_clock(text)
    return clock[0] if clock is not None else None


def utc_slot(timestamp: datetime, offset_hours: float, zone_offset_hours: float | None = None) -> datetime:
    """The standard-time hour slot an instant falls in.

    `zone_offset_hours` says what a naive timestamp means: the civil offset of the site at that
    moment (2 h in a French summer, 1 h otherwise). Without it, a naive timestamp is read as if it
    already were standard time.
    """
    if timestamp.tzinfo is None:
        naive_offset = offset_hours if zone_offset_hours is None else zone_offset_hours
        instant = timestamp.replace(tzinfo=timezone(timedelta(hours=naive_offset)))
    else:
        instant = timestamp
    local = instant.astimezone(UTC) + timedelta(hours=offset_hours)
    return local.replace(tzinfo=None, minute=0, second=0, microsecond=0)


def slot_index(
    timestamp: datetime, year: int, offset_hours: float, zone_offset_hours: float | None = None
) -> int | None:
    """The 0-based hour of `year` an instant belongs to, or `None` when it falls outside it."""
    slot = utc_slot(timestamp, offset_hours, zone_offset_hours)
    if slot.year != year:
        return None
    return (slot - datetime(year, 1, 1)).days * 24 + slot.hour


def grid(year: int) -> list[datetime]:
    """Every hour slot of `year`, in order."""
    start = datetime(year, 1, 1)
    return [start + timedelta(hours=hour) for hour in range(hours_in_year(year))]


def month_of_slot(year: int) -> list[int]:
    """The 0-based month of each slot."""
    return [slot.month - 1 for slot in grid(year)]


def hour_of_day_of_slot(year: int) -> list[int]:
    return [slot.hour for slot in grid(year)]


def day_of_week_of_slot(year: int) -> list[int]:
    """Monday is 0, as `datetime.weekday` has it."""
    return [slot.weekday() for slot in grid(year)]


def month_lengths(year: int) -> list[int]:
    return [len([slot for slot in grid(year) if slot.month - 1 == month]) // 24 for month in range(12)]


def month_slot_ranges(year: int) -> list[tuple[int, int]]:
    """The `[start, stop)` slice of each month, so sums never scan the year once more."""
    ranges: list[tuple[int, int]] = []
    start = 0
    for day_count in month_lengths(year):
        stop = start + day_count * 24
        ranges.append((start, stop))
        start = stop
    return ranges


def monthly_sums(year: int, values: list[float]) -> list[float]:
    return [round(sum(values[start:stop]), 3) for start, stop in month_slot_ranges(year)]


def iso_date(slot: datetime) -> str:
    return slot.strftime("%Y-%m-%dT%H:00")


def _last_sunday(year: int, month: int) -> datetime:
    day = 31
    while True:
        candidate = datetime(year, month, day, 0, 0)
        if candidate.weekday() == 6:
            return candidate
        day -= 1


def paris_civil_offset_hours(naive_local: datetime) -> float:
    """The offset of mainland France at a local civil time: +2 h in summer, +1 h in winter.

    Daylight saving is the last Sunday of March at 02:00 and the last Sunday of October at 03:00,
    which is exact without a timezone database — `zoneinfo` needs system tzdata that a slim image may
    not carry, and this app's audience is French.
    """
    if naive_local.year < 1996:
        return 1.0
    start = _last_sunday(naive_local.year, 3).replace(hour=2)
    end = _last_sunday(naive_local.year, 10).replace(hour=3)
    return 2.0 if start <= naive_local < end else 1.0


def civil_offset_hours(latitude: float, longitude: float, naive_local: datetime) -> float:
    """What a naive timestamp in a meter export means, in hours from UTC."""
    if in_france(latitude, longitude):
        return paris_civil_offset_hours(naive_local)
    return site_offset_hours(latitude, longitude)
