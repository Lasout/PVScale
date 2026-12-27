"""Domain tests: the consumption reader, the tariff grid and the battery dispatch.

The route tests check the contract; these check the arithmetic behind it, on the two failures that
would be silent — a file read with the wrong unit, and a dispatch that loses or invents energy.
"""

from __future__ import annotations

import pytest

from api.solar import consumption, simulation, tariffs

YEAR = 2021
# A whole year, so nothing is extrapolated: 4380 kWh, the average French household.
ANNUAL_KWH = 4380.0


def _two_days_watts() -> str:
    """An Enedis-shaped export: semicolons, decimal commas, half-hour steps, a value in watts."""
    lines = ["Horodate;Valeur;Type de valeur"]
    for day in (1, 2):
        for step in range(48):
            hour, minute = divmod(step * 30, 60)
            lines.append(f"2025-03-0{day}T{hour:02d}:{minute:02d}:00+01:00;500,0;Puissance")
    return "\n".join(lines)


def _daily_index() -> str:
    """A Linky-style daily export of a running index, in kWh."""
    lines = ["Date;Index"]
    for day in range(1, 11):
        lines.append(f"0{day}/03/2025;{1000 + day * 12},5")
    return "\n".join(lines)


def test_a_watts_export_is_read_as_power_and_normalised_to_the_year() -> None:
    profile = consumption.parse_csv(
        _two_days_watts(), year=YEAR, latitude=45.76, longitude=4.84, annual_kwh=ANNUAL_KWH
    )

    assert profile.detected_unit == "w"
    assert profile.step_minutes == 30
    assert profile.days_covered == 2
    assert profile.annual_kwh == pytest.approx(ANNUAL_KWH, rel=1e-3)
    # 500 W for half an hour is 0,25 kWh: the daily total follows, whatever the step.
    assert sum(profile.daily_kwh) == pytest.approx(ANNUAL_KWH / 365, rel=1e-2)


def test_a_cumulative_index_is_differenced() -> None:
    profile = consumption.parse_csv(
        _daily_index(), year=YEAR, latitude=45.76, longitude=4.84, annual_kwh=ANNUAL_KWH
    )

    assert profile.detected_unit == "kwh_index"
    assert profile.annual_kwh == pytest.approx(ANNUAL_KWH, rel=1e-3)


def test_a_file_that_is_not_a_consumption_series_is_refused() -> None:
    with pytest.raises(consumption.ConsumptionError):
        consumption.parse_csv("a;b\nc;d", year=YEAR, latitude=45.0, longitude=4.0)


def test_the_tariff_grid_refuses_what_does_not_exist() -> None:
    with pytest.raises(tariffs.TariffError):
        tariffs.subscription_eur_per_year("base", 36)
    with pytest.raises(tariffs.TariffError):
        tariffs.subscription_eur_per_year("tempo", 3)
    # Base survives only where a new subscriber can still buy it.
    assert tariffs.option("base").kva_choices == (3, 6)


def test_a_custom_heures_creuses_window_must_have_eight_hours() -> None:
    with pytest.raises(tariffs.TariffError):
        tariffs.hc_hours("custom", 1, [0, 1, 2])
    with pytest.raises(tariffs.TariffError):
        tariffs.hc_hours("inconnue", 1, None)
    assert len(tariffs.hc_hours("custom", 1, [22, 23, 0, 1, 2, 3, 4, 5])) == 8


def _yearly(pv_per_hour: float, load_per_hour: float) -> tuple[list[float], list[float], list[float]]:
    """8760 hours of a two-state day: the sun, then the night."""
    pv: list[float] = []
    load: list[float] = []
    for _ in range(4380):
        pv.extend([pv_per_hour, 0.0])
        load.extend([load_per_hour, load_per_hour])
    prices = [0.20] * len(load)
    return pv, load, prices


def test_the_dispatch_conserves_energy_and_a_battery_cuts_the_imports() -> None:
    pv, load, prices = _yearly(2.0, 1.0)

    without, _ = simulation.simulate(pv_kwh_per_kwp=pv, kwc=1.0, load=load, prices=prices)
    with_battery, _ = simulation.simulate(
        pv_kwh_per_kwp=pv,
        kwc=1.0,
        load=load,
        prices=prices,
        battery=simulation.Battery(2.0),
    )

    # Every produced kWh is either consumed on the spot or injected: nothing is created, nothing lost.
    assert without.self_consumed_kwh + without.injected_kwh == pytest.approx(without.production_kwh)
    assert with_battery.self_consumed_kwh + with_battery.injected_kwh == pytest.approx(
        with_battery.production_kwh
    )
    assert with_battery.imported_kwh < without.imported_kwh
    assert with_battery.injected_kwh < without.injected_kwh
    # The battery is not free: what it stores comes out smaller than what went in.
    assert with_battery.discharged_kwh < with_battery.battery_throughput_kwh


def test_grid_charging_never_makes_the_coverage_negative() -> None:
    pv, load, _ = _yearly(0.0, 1.0)
    prices = []
    for _ in range(365):
        prices.extend([0.1356] * 6 + [0.7295] * 18)

    dispatch, _ = simulation.simulate(
        pv_kwh_per_kwp=pv,
        kwc=0.0,
        load=load,
        prices=prices,
        battery=simulation.Battery(4.0, arbitrage=True),
    )

    assert dispatch.grid_charged_kwh > 0
    assert dispatch.pv_covered_kwh >= 0
    assert dispatch.pv_covered_kwh <= dispatch.consumption_kwh


def test_a_battery_is_replaced_inside_the_horizon() -> None:
    common = {
        "capex_eur": 6000.0,
        "annual_savings_eur": 600.0,
        "annual_production_kwh": 3800.0,
        "horizon_years": 25,
        "discount_rate_pct": 4.0,
        "price_escalation_pct": 2.0,
        "degradation_pct": 0.5,
        "om_pct": 1.0,
    }
    without = simulation.economics_of(**common)
    with_replacement = simulation.economics_of(**common, replacement_eur=4000.0)

    assert with_replacement.npv_eur < without.npv_eur
    # Payback is net of the operating costs, not gross: 6000 / (600 - 60), rounded to the cent.
    assert without.payback_years == pytest.approx(6000.0 / (600.0 - 60.0), abs=0.01)


# RÉSÉDA is the format the French energy portals export, and the two shapes below are verbatim
# samples: a title line before the header, `dd-mm-yyyy` dates, decimal points, a daily total beside a
# meter index, and a half-hourly load curve whose clock lives in its own column.
RESEDA_DAILY = """;;BASE Base;BASE Base;;;;;;;;;;;;;;;;
Date;Nature relève;Consommation (kWh);Index;;;;;;;;;;;;;;;;
01-01-2026;evt réelle;76;5044;;;;;;;;;;;;;;;;
02-01-2026;evt réelle;75;5120;;;;;;;;;;;;;;;;
03-01-2026;evt réelle;81;5195;;;;;;;;;;;;;;;;
"""

RESEDA_HALF_HOURLY = """Date;Heure;Calendrier;Poste;Puissance (W);
01/01/2026;00:00:00;;toutes heures banalisé;2542;
01/01/2026;00:30:00;;toutes heures banalisé;2592;
01/01/2026;01:00:00;;toutes heures banalisé;2606;
01/01/2026;01:30:00;;toutes heures banalisé;2618;
01/01/2026;02:00:00;;toutes heures banalisé;2630;
01/01/2026;02:30:00;;toutes heures banalisé;2688;
01/01/2026;03:00:00;;toutes heures banalisé;2670;
01/01/2026;03:30:00;;toutes heures banalisé;2698;
01/01/2026;04:00:00;;toutes heures banalisé;2922;
01/01/2026;04:30:00;;toutes heures banalisé;3072;
01/01/2026;05:00:00;;toutes heures banalisé;3032;
01/01/2026;05:30:00;;toutes heures banalisé;3026;
01/01/2026;06:00:00;;toutes heures banalisé;3054;
01/01/2026;06:30:00;;toutes heures banalisé;3082;
01/01/2026;07:00:00;;toutes heures banalisé;4716;
"""


def test_a_dd_mm_yyyy_date_is_not_read_as_a_utc_offset() -> None:
    """`01-01-2026` ends with `-2026`, which looks exactly like a UTC offset. It is not one."""
    from datetime import datetime

    from api.solar.timeseries import parse_timestamp

    assert parse_timestamp("01-01-2026") == datetime(2026, 1, 1)
    assert parse_timestamp("31-12-2025") == datetime(2025, 12, 31)
    # A real offset, after a real time, still bites.
    assert parse_timestamp("2025-03-01T00:30:00+01:00") is not None
    assert parse_timestamp("2025-03-01T00:30:00+01:00").utcoffset().total_seconds() == 3600


def test_a_reseda_daily_export_is_read_with_its_preamble_and_its_kwh_column() -> None:
    profile = consumption.parse_csv(
        RESEDA_DAILY, year=YEAR, latitude=45.76, longitude=4.84, annual_kwh=ANNUAL_KWH
    )

    assert profile.detected_unit == "kwh_step"
    assert profile.step_minutes == 1440
    assert profile.days_covered == 3
    assert profile.rows_read == 3
    assert profile.annual_kwh == pytest.approx(ANNUAL_KWH, rel=1e-3)
    # The daily total is spread over the day it belongs to, morning included.
    assert sum(profile.daily_kwh) == pytest.approx(ANNUAL_KWH / 365, rel=1e-2)
    assert profile.daily_kwh[7] > 0


def test_a_reseda_half_hourly_curve_keeps_its_thirty_minute_step() -> None:
    profile = consumption.parse_csv(RESEDA_HALF_HOURLY, year=YEAR, latitude=45.76, longitude=4.84)

    assert profile.detected_unit == "w"
    assert profile.step_minutes == 30
    assert profile.rows_read == 15
    # The two half-hours of hour 0 sum into it, and the file's own shape survives the projection: the
    # ratio between the first two hours is the ratio of their average power.
    assert profile.daily_kwh[0] / profile.daily_kwh[1] == pytest.approx(
        (2.542 + 2.592) / (2.606 + 2.618), rel=0.02
    )
