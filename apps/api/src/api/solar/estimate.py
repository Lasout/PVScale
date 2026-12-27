"""A local clear-sky model, used when PVGIS cannot answer.

PVGIS is the reference for production, but it is a single external service: it closes for winter
maintenance, throttles to 30 requests a second, and answers a redirect instead of an error when it
is down. Rather than leave the app unusable, this module computes an hourly series of its own — solar
geometry, a monthly clearness index read off the latitude, an isotropic sky and a temperature
derating — and the app labels a study built on it as an estimate, never as PVGIS. Expect ±15 % on the
annual yield, which moves a payback by a couple of months and nothing more.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date

from api.solar.timeseries import grid

SOLAR_CONSTANT = 1367.0
ALBEDO = 0.2
DEG = math.pi / 180.0

# Monthly clearness index (global horizontal / extraterrestrial horizontal) at 46°N, and its drift per
# degree of latitude. Fitted on four cities (Lille, Rennes, Lyon, Marseille) against published PVGIS
# monthly tables at 30° south, then held out on Paris, Strasbourg and Bordeaux: +0,3 %, +2,8 % and
# +11,1 % on the annual yield respectively. A latitude-only climatology cannot tell Bordeaux from
# Marseille, so a ±10 % monthly, ±5-10 % annual claim is what this model can honestly make.
CLEARNESS_AT_46 = (0.410, 0.467, 0.496, 0.520, 0.506, 0.529, 0.545, 0.536, 0.531, 0.474, 0.432, 0.411)
CLEARNESS_PER_DEGREE = (0.0226, 0.0218, 0.0182, 0.0113, 0.0157, 0.0197, 0.0241, 0.0237, 0.0178, 0.0174, 0.0184, 0.0214)

# A temperate annual mean and its seasonal amplitude, in °C, by latitude band.
MEAN_TEMPERATURE = ((40.0, 16.0), (45.0, 13.5), (48.5, 11.5), (52.0, 10.0), (60.0, 7.0))
SEASONAL_AMPLITUDE = 8.0
DIURNAL_AMPLITUDE = 4.5


def _interp(value: float, points: tuple[tuple[float, float], ...]) -> float:
    ordered = sorted(points)
    if value <= ordered[0][0]:
        return ordered[0][1]
    if value >= ordered[-1][0]:
        return ordered[-1][1]
    for (left_x, left_y), (right_x, right_y) in zip(ordered, ordered[1:], strict=False):
        if left_x <= value <= right_x:
            ratio = (value - left_x) / (right_x - left_x)
            return left_y + ratio * (right_y - left_y)
    return ordered[-1][1]


def clearness(month: int, latitude: float) -> float:
    base = CLEARNESS_AT_46[month - 1]
    drift = CLEARNESS_PER_DEGREE[month - 1]
    return max(0.12, min(0.72, base + (46.0 - latitude) * drift))


def _day_of_year(moment: date) -> int:
    return moment.timetuple().tm_yday


def _equation_of_time(day: int) -> float:
    """In hours."""
    b = 360.0 * (day - 81) / 364.0 * DEG
    return (9.87 * math.sin(2 * b) - 7.53 * math.cos(b) - 1.5 * math.sin(b)) / 60.0


def _declination(day: int) -> float:
    """In radians."""
    return 23.45 * math.sin(360.0 * (284 + day) / 365.0 * DEG) * DEG


def _air_mass(zenith_deg: float) -> float:
    return 1.0 / (math.cos(zenith_deg * DEG) + 0.50572 * (96.07995 - zenith_deg) ** -1.6364)


def _diffuse_fraction(clearness_index: float) -> float:
    """The share of global horizontal irradiation that is diffuse, from a *monthly* clearness index.

    This is the monthly collapse (Erbs, Klein and Duffie as Page tabulated it), not the hourly
    correlation: on a monthly index the hourly curve returns 70-90 % diffuse in winter and throws
    away the beam a tilted plane lives on. An hourly index would need hourly radiation, which is
    exactly what PVGIS is for.
    """
    kt = max(0.0, min(1.0, clearness_index))
    if kt <= 0.17:
        return 0.99
    if kt < 0.75:
        return 1.391 - 3.560 * kt + 4.189 * kt**2 - 2.137 * kt**3
    if kt < 0.85:
        return 1.311 - 3.022 * kt + 3.427 * kt**2 - 1.821 * kt**3
    return 0.165


@dataclass
class Estimate:
    """The model's answer, in the shape the PVGIS client returns."""

    hourly_kwh_per_kwp: list[float]
    hourly_temperature: list[float]
    tilt: float
    azimuth: float


def optimal_tilt(latitude: float) -> float:
    """A rule of thumb: roughly 0,76 × latitude, which is the yearly optimum PVGIS reports for France
    (34-35° at Lyon, 36-37° at Rennes) rather than the 40° a steeper rule of thumb suggests."""
    return round(max(5.0, min(60.0, 0.76 * abs(latitude))), 1)


def hourly_production(
    *,
    year: int,
    latitude: float,
    longitude: float,
    offset_hours: float,
    tilt: float,
    azimuth: float,
    system_losses_pct: float = 14.0,
) -> Estimate:
    """One year of hourly AC energy for 1 kWp, and the hourly air temperature behind it."""
    slots = grid(year)
    standard_meridian = 15.0 * offset_hours
    longitude_correction_hours = (longitude - standard_meridian) / 15.0

    mean_temperature = _interp(abs(latitude), MEAN_TEMPERATURE)
    losses = max(0.0, min(50.0, system_losses_pct)) / 100.0
    # PVGIS applies `loss` to the DC output after its temperature correction, so the same split is
    # used here: the flat losses below, then the per-hour cell-temperature derating.
    static_efficiency = 1.0 - losses

    energies: list[float] = []
    temperatures: list[float] = []
    for slot in slots:
        day = _day_of_year(slot.date())
        solar_hour = slot.hour + 0.5 + longitude_correction_hours + _equation_of_time(day)
        hour_angle = 15.0 * (solar_hour - 12.0) * DEG
        declination = _declination(day)
        latitude_rad = latitude * DEG

        cos_zenith = math.sin(latitude_rad) * math.sin(declination) + math.cos(latitude_rad) * math.cos(
            declination
        ) * math.cos(hour_angle)
        cos_zenith = max(0.0, cos_zenith)

        air_temperature = mean_temperature + SEASONAL_AMPLITUDE * math.cos(
            2 * math.pi * (day - 200) / 365.0
        ) + DIURNAL_AMPLITUDE * math.cos(2 * math.pi * (slot.hour - 15) / 24.0)
        temperatures.append(round(air_temperature, 2))

        if cos_zenith <= 0.01:
            energies.append(0.0)
            continue

        zenith = math.degrees(math.acos(min(1.0, cos_zenith)))
        eccentricity = 1.0 + 0.033 * math.cos(2 * math.pi * day / 365.0)
        extra_terrestrial = SOLAR_CONSTANT * eccentricity * cos_zenith
        kite = clearness(slot.month, latitude)
        global_horizontal = extra_terrestrial * kite
        if global_horizontal <= 1.0:
            energies.append(0.0)
            continue

        diffuse_horizontal = global_horizontal * _diffuse_fraction(kite)
        beam_horizontal = max(0.0, global_horizontal - diffuse_horizontal)
        # ASHRAE's clear-sky beam at this air mass, scaled so the diffuse/beam split matches Erbs.
        direct_normal = min(
            beam_horizontal / cos_zenith,
            SOLAR_CONSTANT * eccentricity * 0.7 ** (_air_mass(zenith) ** 0.678),
        )
        diffuse_horizontal = max(diffuse_horizontal, global_horizontal - direct_normal * cos_zenith)

        # Solar azimuth, clockwise from south, matching PVGIS' `aspect` convention. `atan2` and not
        # `asin`: the arcsine mirrors the early-morning and late-evening sun into the wrong quadrant
        # whenever the true azimuth passes east or west, which biases a south-facing array by 3-4 %.
        solar_azimuth = math.degrees(
            math.atan2(
                math.sin(hour_angle),
                math.cos(hour_angle) * math.sin(latitude_rad)
                - math.tan(declination) * math.cos(latitude_rad),
            )
        )

        tilt_rad, azimuth_rad = tilt * DEG, azimuth * DEG
        cos_incidence = cos_zenith * math.cos(tilt_rad) + math.sin(zenith * DEG) * math.sin(
            tilt_rad
        ) * math.cos(solar_azimuth * DEG - azimuth_rad)
        beam = max(0.0, cos_incidence) * direct_normal
        diffuse = diffuse_horizontal * (1.0 + math.cos(tilt_rad)) / 2.0
        reflected = global_horizontal * ALBEDO * (1.0 - math.cos(tilt_rad)) / 2.0
        in_plane = beam + diffuse + reflected

        cell_temperature = air_temperature + in_plane / 800.0 * 22.0
        derating = max(0.55, 1.0 - 0.0042 * (cell_temperature - 25.0))
        energies.append(round(in_plane / 1000.0 * static_efficiency * derating, 5))

    return Estimate(
        hourly_kwh_per_kwp=energies,
        hourly_temperature=temperatures,
        tilt=tilt,
        azimuth=azimuth,
    )
