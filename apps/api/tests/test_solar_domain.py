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
    # A 12 kVA Base contract exists and is still billed, so its price must be readable: the study has
    # to reproduce the bill the household actually pays.
    assert tariffs.subscription_eur_per_year("base", 12) == 286.86
    assert tariffs.option("base").kva_choices == (3, 6, 9, 12, 15)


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


def test_two_pitches_are_weighted_by_their_share(monkeypatch: pytest.MonkeyPatch) -> None:
    """A two-pitch roof is the sum of its planes, never a single orientation pretending to be both."""
    import asyncio

    from api.solar import pvgis, study
    from api.solar.models import (
        ConsumptionSpec,
        LocationSpec,
        PlaneSpec,
        PlantSpec,
        SizingSpec,
        StudyRequest,
    )

    def unavailable(**_: object) -> None:
        raise pvgis.PvgisUnavailable("service fermé pour la maintenance")

    monkeypatch.setattr(pvgis, "fetch_series", unavailable)

    def run(planes: list[PlaneSpec]) -> object:
        request = StudyRequest(
            location=LocationSpec(latitude=45.76, longitude=4.84),
            plant=PlantSpec(planes=planes),
            consumption=ConsumptionSpec(mode="annual", annual_kwh=4000.0),
            sizing=SizingSpec(kwc_min=3, kwc_max=3, kwc_step=1, battery_options=[0]),
            year=YEAR,
        )
        return asyncio.run(study.run(request))

    east = run([PlaneSpec(tilt_deg=30, azimuth_deg=-60)])
    west = run([PlaneSpec(tilt_deg=30, azimuth_deg=60)])
    both = run(
        [
            PlaneSpec(tilt_deg=30, azimuth_deg=-60, share=0.7, label="Est"),
            PlaneSpec(tilt_deg=30, azimuth_deg=60, share=0.3, label="Ouest"),
        ]
    )

    assert [plane.label for plane in both.source.planes] == ["Est", "Ouest"]
    assert [plane.share for plane in both.source.planes] == [0.7, 0.3]
    assert both.source.degraded is True
    # The weighted mean of the two single-plane yields, which is what the aggregate must be.
    expected = 0.7 * east.recommended.production_kwh + 0.3 * west.recommended.production_kwh
    assert both.recommended.production_kwh == pytest.approx(expected, rel=1e-3)


def test_pvgis_planes_are_summed_and_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    """With PVGIS answering, one request per plane, summed by share and reported per plane."""
    import asyncio

    from api.solar import pvgis, study
    from api.solar.models import (
        ConsumptionSpec,
        LocationSpec,
        PlaneSpec,
        PlantSpec,
        SizingSpec,
        StudyRequest,
    )

    async def fake_fetch(**kwargs: object) -> pvgis.PvgisSeries:
        azimuth = float(kwargs["azimuth"])
        # A plane facing east yields 1 kWh/kWc/h, one facing west 3: half of each averages to 2.
        power = 1.0 if azimuth < 0 else 3.0
        return pvgis.PvgisSeries(
            hourly_kwh_per_kwp=[power] * 8760,
            hourly_temperature=[10.0] * 8760,
            year=2021,
            tilt=float(kwargs["tilt"] or 30),
            azimuth=azimuth,
            database="PVGIS-SARAH3",
        )

    monkeypatch.setattr(pvgis, "fetch_series", fake_fetch)

    request = StudyRequest(
        location=LocationSpec(latitude=45.76, longitude=4.84),
        plant=PlantSpec(
            planes=[
                PlaneSpec(tilt_deg=30, azimuth_deg=-60, share=0.5, label="Est"),
                PlaneSpec(tilt_deg=30, azimuth_deg=60, share=0.5, label="Ouest"),
            ]
        ),
        consumption=ConsumptionSpec(mode="annual", annual_kwh=4000.0),
        sizing=SizingSpec(kwc_min=2, kwc_max=2, kwc_step=1, battery_options=[0]),
        year=YEAR,
    )
    result = asyncio.run(study.run(request))

    assert result.source.provider == "pvgis"
    assert result.source.database == "PVGIS-SARAH3"
    assert result.source.degraded is False
    assert [round(plane.annual_kwh_per_kwp) for plane in result.source.planes] == [8760, 26280]
    # 2 kWc on an aggregate of 2 kWh/kWc/h, clipped by nothing: 2 × 2 × 8760.
    assert result.recommended.production_kwh == pytest.approx(2 * 2.0 * 8760, rel=1e-3)


def _quote_study(monkeypatch: pytest.MonkeyPatch, **quote: float):
    """A study priced with the user's own quote, on a fixed 6 kWc array and no battery."""
    import asyncio

    from api.solar import pvgis, study
    from api.solar.models import (
        ConsumptionSpec,
        CostSpec,
        LocationSpec,
        QuoteSpec,
        SizingSpec,
        StudyRequest,
    )

    async def fake_fetch(**kwargs: object) -> pvgis.PvgisSeries:
        return pvgis.PvgisSeries(
            hourly_kwh_per_kwp=[0.5 if 8 <= index % 24 <= 18 else 0.0 for index in range(8760)],
            hourly_temperature=[10.0] * 8760,
            year=2021,
            tilt=30.0,
            azimuth=0.0,
            database="PVGIS-SARAH3",
        )

    monkeypatch.setattr(pvgis, "fetch_series", fake_fetch)

    request = StudyRequest(
        location=LocationSpec(latitude=45.76, longitude=4.84),
        consumption=ConsumptionSpec(mode="annual", annual_kwh=4500.0),
        cost=CostSpec(capex_per_kwc=1500.0, fixed_cost_eur=1000.0),
        sizing=SizingSpec(kwc_min=3, kwc_max=9, kwc_step=3, battery_options=[0]),
        quote=QuoteSpec(**quote),
        year=YEAR,
    )
    return asyncio.run(study.run(request))


def test_a_quote_is_priced_at_its_own_total(monkeypatch: pytest.MonkeyPatch) -> None:
    """The quote's price replaces the cost model: that is the whole point of evaluating one."""
    result = _quote_study(monkeypatch, price_eur=15000.0, kwc=6.0, battery_kwh=0.0)

    assert result.quote is not None
    assert result.quote.scenario.economics.capex_eur == pytest.approx(15000.0)
    assert result.quote.price_per_kwc_eur == pytest.approx(2500.0)
    # `best` is the study's own recommendation, priced by the cost model, and the gaps are the
    # plain differences against it — the numbers the page puts side by side.
    assert result.quote.best.kwc == result.recommended.kwc
    assert result.quote.best.economics.capex_eur == pytest.approx(
        result.quote.best.kwc * 1500.0 + 1000.0
    )
    assert result.quote.capex_gap_eur == pytest.approx(
        result.quote.scenario.economics.capex_eur - result.quote.best.economics.capex_eur
    )
    assert result.quote.npv_gap_eur == pytest.approx(
        result.quote.scenario.economics.npv_eur - result.recommended.economics.npv_eur, abs=1.0
    )
    assert result.quote.market_gap_pct == pytest.approx(
        (result.quote.price_per_kwc_eur / result.quote.market_price_per_kwc_eur - 1) * 100, abs=0.2
    )
    assert result.quote.verdict != "sans"


def test_a_cheap_quote_wins_and_a_dear_one_asks_for_a_counter_offer(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Same installation, two prices: the verdict has to move with the price, not the weather."""
    cheap = _quote_study(monkeypatch, price_eur=6000.0, kwc=6.0, battery_kwh=0.0)
    dear = _quote_study(monkeypatch, price_eur=40000.0, kwc=6.0, battery_kwh=0.0)

    assert cheap.quote is not None
    assert dear.quote is not None
    assert cheap.quote.scenario.production_kwh == pytest.approx(dear.quote.scenario.production_kwh)
    assert cheap.quote.scenario.economics.npv_eur > dear.quote.scenario.economics.npv_eur
    assert cheap.quote.verdict in {"pertinente", "a_arbitrer"}
    assert dear.quote.verdict == "defavorable"
    assert dear.quote.price_per_kwc_eur > dear.quote.market_price_per_kwc_eur


def test_a_quote_that_cannot_pay_for_itself_is_told_plainly() -> None:
    """A verdict is a sentence the user reads, so it names the price and what it costs them."""
    from api.solar import simulation

    def scenario(capex: float, savings: float) -> simulation.Scenario:
        economics = simulation.economics_of(
            capex_eur=capex,
            annual_savings_eur=savings,
            annual_production_kwh=6000.0,
            horizon_years=25,
            discount_rate_pct=4.0,
            price_escalation_pct=2.0,
            degradation_pct=0.5,
            om_pct=1.0,
            replacement_eur=0.0,
            battery_life_years=12,
        )
        return simulation.Scenario(
            kwc=6.0,
            battery_kwh=0.0,
            production_kwh=6000.0,
            consumption_kwh=4500.0,
            self_consumed_kwh=2000.0,
            pv_covered_kwh=2000.0,
            injected_kwh=4000.0,
            imported_kwh=2500.0,
            self_consumption_rate=0.33,
            coverage_rate=0.44,
            autonomy_rate=0.44,
            clipped_kwh=0.0,
            bill_without_eur=1200.0,
            bill_with_eur=1200.0 - savings,
            injection_revenue_eur=0.0,
            subscription_eur_per_year=180.0,
            savings_eur=savings,
            battery_discharged_kwh=0.0,
            battery_cycles=0.0,
            battery_grid_charge_kwh=0.0,
            economics=economics,
        )

    best = scenario(10000.0, 900.0)
    honest = scenario(12000.0, 900.0)
    verdict, note = simulation.quote_verdict(
        honest, best, price_per_kwc=2000.0, market_per_kwc=1667.0, horizon_years=25
    )

    assert verdict in {"pertinente", "a_arbitrer"}
    assert "€/kWc" in note

    ruinous = scenario(45000.0, 900.0)
    verdict, note = simulation.quote_verdict(
        ruinous, best, price_per_kwc=7500.0, market_per_kwc=1667.0, horizon_years=25
    )

    assert verdict == "defavorable"
    assert "rembourse pas" in note


def test_a_locale_this_catalogue_does_not_know_falls_back_to_french() -> None:
    """A missing translation degrades the sentence, never the study."""
    from api.solar import messages

    assert messages.resolve_locale(None) == "fr"
    assert messages.resolve_locale("") == "fr"
    assert messages.resolve_locale("fr-FR") == "fr"
    assert messages.resolve_locale("en-GB") == "en"
    assert messages.resolve_locale("en;q=0.9,fr;q=0.4") == "en"
    assert messages.resolve_locale("de-DE") == "fr"
    # Every message has both columns: a new key cannot ship with only one language.
    for key, entry in messages.MESSAGES.items():
        assert set(entry) == set(messages.LOCALES), key


def test_numbers_follow_the_locale() -> None:
    from api.solar import messages

    assert messages.num("fr", 2333) == "2\u202f333"
    assert messages.num("en", 2333) == "2,333"
    assert messages.num("fr", -3997) == "\u22123\u202f997"
    assert messages.num("en", 6.25, 1) == "6.2"


def test_an_english_study_writes_its_sentences_in_english(monkeypatch: pytest.MonkeyPatch) -> None:
    """The UI can be English, so the sentences the server composes must be too."""
    import asyncio

    from api.solar import pvgis, study
    from api.solar.models import (
        ConsumptionSpec,
        LocationSpec,
        QuoteSpec,
        SizingSpec,
        StudyRequest,
    )

    async def fake_fetch(**_: object) -> pvgis.PvgisSeries:
        return pvgis.PvgisSeries(
            hourly_kwh_per_kwp=[0.4 if 9 <= index % 24 <= 17 else 0.0 for index in range(8760)],
            hourly_temperature=[12.0] * 8760,
            year=2021,
            tilt=30.0,
            azimuth=0.0,
            database="PVGIS-SARAH3",
        )

    monkeypatch.setattr(pvgis, "fetch_series", fake_fetch)

    request = StudyRequest(
        location=LocationSpec(latitude=48.85, longitude=2.35),
        consumption=ConsumptionSpec(mode="annual", annual_kwh=4200.0),
        sizing=SizingSpec(kwc_min=3, kwc_max=6, kwc_step=3, battery_options=[0, 4]),
        quote=QuoteSpec(price_eur=13000.0, kwc=6.0, battery_kwh=4.0),
        locale="en",
        year=YEAR,
    )
    result = asyncio.run(study.run(request))

    assert result.quote is not None
    assert "€/kWc" in result.quote.verdict_note
    assert "the cost model" in result.quote.verdict_note or "recommended configuration" in (
        result.quote.verdict_note
    )
    assert "roof plane" in (result.source.note or "")
    assert "plan(s)" not in (result.source.note or "")
    notes = " ".join(row.note for row in result.battery.rows)
    assert "cycles a year" in notes or notes == ""


def test_a_pvgis_failure_keeps_its_code_so_the_note_can_be_translated() -> None:
    """The operator's French sentence and the reader's English one must not be coupled by prose."""
    from api.solar import messages, pvgis

    error = pvgis.PvgisUnavailable("PVGIS est en maintenance.", code="maintenance")

    assert error.code == "maintenance"
    assert "maintenance" in messages.reason("fr", error.code, error.reason)
    assert "down for maintenance" in messages.reason("en", error.code, error.reason)
    # A code the catalogue does not know falls back to the caller's sentence rather than raising.
    unknown = pvgis.PvgisUnavailable("Quelque chose de neuf.")
    assert unknown.code == "error"
    assert messages.reason("en", unknown.code, unknown.reason) == "Quelque chose de neuf."
