"""One study: what the API answers when the user presses "Calculer".

The order matters. Production comes first because PVGIS decides the weather year; the consumption
export and the price grid are then projected onto that same year, so an hour always pairs one load,
one production and one price. PVGIS failing is not an error: the study falls back to the local model
and says so in `source`.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass

from api.solar import consumption as consumption_module
from api.solar import estimate, messages, pvgis, simulation, tariffs
from api.solar.models import (
    BatteryAnalysisOut,
    BatteryRowOut,
    ConsumptionInfo,
    EconomicsOut,
    LocationSpec,
    MonthOut,
    PlaneReport,
    ProductionPreview,
    ProductionRequest,
    QuoteOut,
    ScenarioOut,
    SourceInfo,
    StudyRequest,
    StudyResponse,
    TariffComparisonOut,
    TariffInfo,
    TypicalDayOut,
    Verdict,
)
from api.solar.timeseries import grid, hours_in_year, monthly_sums, site_offset_hours

MAX_SCENARIOS = 96
KWC_PER_SQUARE_METRE = 0.19


def _sizes(sizing, usable_area_m2: float | None) -> list[float]:
    upper = sizing.kwc_max
    if usable_area_m2:
        upper = min(upper, round(usable_area_m2 * KWC_PER_SQUARE_METRE, 2))
    upper = max(upper, sizing.kwc_min)
    step = max(0.25, sizing.kwc_step)
    values: list[float] = []
    current = sizing.kwc_min
    while current <= upper + 1e-9 and len(values) < 16:
        values.append(round(current, 2))
        current += step
    if not values:
        values = [round(sizing.kwc_min, 2)]
    return values


def _batteries(options: list[float]) -> list[float]:
    cleaned = sorted({round(max(0.0, min(40.0, value)), 1) for value in options})
    return cleaned[:8] or [0.0]


def _battery_reference_kwc(
    sizes: list[float], pv_per_kwp: list[float], annual_load_kwh: float, floor: float
) -> float:
    """The array size the battery question is asked at.

    A battery stores surplus, and an array too small to have any makes every battery look pointless.
    The comparison is therefore run at the first size whose yearly production covers the household's
    yearly consumption — "if you aimed for autonomy, what would a battery add" — never below the size
    the study already recommends.
    """
    annual_pv_per_kwc = sum(pv_per_kwp)
    if annual_pv_per_kwc <= 0:
        return max(floor, sizes[-1] if sizes else floor)
    needed = annual_load_kwh / annual_pv_per_kwc
    above = [size for size in sizes if size >= needed]
    reference = above[0] if above else sizes[-1]
    return max(floor, reference)


def _daily_mean_temperature(year: int, hourly: list[float]) -> list[float]:
    means: list[float] = []
    for start in range(0, len(hourly) - 23, 24):
        window = hourly[start : start + 24]
        means.append(sum(window) / len(window))
    return means


@dataclass
class _PlaneResult:
    """One plane's contribution, and what the source did with it."""

    series: list[float]
    temperatures: list[float]
    report: PlaneReport
    degraded: bool
    note: str | None = None
    database: str | None = None
    series_year: int | None = None


def _shares(planes: list) -> list[float]:
    """Each plane's share of the installed power, normalised to sum to one.

    Equal shares when the caller sends none, which is what "one roof, two pitches" means in practice.
    """
    weights = [max(0.0, float(getattr(plane, "share", 1.0) or 0.0)) for plane in planes]
    total = sum(weights)
    if total <= 0:
        return [1.0 / len(planes)] * len(planes)
    return [weight / total for weight in weights]


async def _plane_series(
    location: LocationSpec,
    plane,
    plant,
    *,
    year: int,
    offset_hours: float,
    locale: messages.Locale = messages.DEFAULT_LOCALE,
) -> _PlaneResult:
    """One plane's hourly series for 1 kWc, from PVGIS or from the local model."""
    try:
        series = await pvgis.fetch_series(
            latitude=location.latitude,
            longitude=location.longitude,
            tilt=plane.tilt_deg,
            azimuth=plane.azimuth_deg,
            year=year,
            offset_hours=offset_hours,
            losses=plant.system_losses_pct,
            mounting=plant.mounting,
        )
    except pvgis.PvgisUnavailable as error:
        estimated_tilt = plane.tilt_deg if plane.tilt_deg is not None else estimate.optimal_tilt(location.latitude)
        model = estimate.hourly_production(
            year=year,
            latitude=location.latitude,
            longitude=location.longitude,
            offset_hours=offset_hours,
            tilt=estimated_tilt,
            azimuth=plane.azimuth_deg,
            system_losses_pct=plant.system_losses_pct,
        )
        return _PlaneResult(
            series=model.hourly_kwh_per_kwp,
            temperatures=model.hourly_temperature,
            report=PlaneReport(
                label=plane.label,
                tilt_deg=estimated_tilt,
                azimuth_deg=plane.azimuth_deg,
                share=0.0,
                annual_kwh_per_kwp=round(sum(model.hourly_kwh_per_kwp), 1),
                optimal_angles=plane.tilt_deg is None,
            ),
            degraded=True,
            note=messages.reason(locale, error.code, error.reason),
        )

    return _PlaneResult(
        series=series.hourly_kwh_per_kwp,
        temperatures=series.hourly_temperature,
        report=PlaneReport(
            label=plane.label,
            tilt_deg=round(series.tilt, 1),
            azimuth_deg=round(series.azimuth, 1),
            share=0.0,
            annual_kwh_per_kwp=round(sum(series.hourly_kwh_per_kwp), 1),
            optimal_angles=series.optimal_angles,
        ),
        degraded=False,
        note=" ".join(series.warnings) or None,
        database=series.database,
        series_year=series.year,
    )


async def _production(
    location: LocationSpec,
    plant,
    year: int | None,
    locale: messages.Locale = messages.DEFAULT_LOCALE,
) -> tuple[SourceInfo, list[float], list[float]]:
    """The plant's hourly series per installed kWc: every plane, weighted by its share."""
    offset_hours = site_offset_hours(location.latitude, location.longitude)
    wanted_year = year or pvgis.DEFAULT_YEAR
    shares = _shares(plant.planes)

    # One PVGIS request per plane, in parallel: a two-pitch roof is two calls, not two round trips of
    # latency one after the other.
    results = await asyncio.gather(
        *(
            _plane_series(
                location,
                plane,
                plant,
                year=wanted_year,
                offset_hours=offset_hours,
                locale=locale,
            )
            for plane in plant.planes
        )
    )

    length = hours_in_year(wanted_year)
    aggregate = [0.0] * length
    temperature = [0.0] * length
    reports: list[PlaneReport] = []
    reasons: list[str] = []
    warnings: list[str] = []
    degraded = False
    database: str | None = None
    actual_year = wanted_year

    for share, result in zip(shares, results, strict=True):
        series = result.series[:length]
        temperatures = result.temperatures[:length]
        for index, value in enumerate(series):
            aggregate[index] += share * value
            temperature[index] += share * (temperatures[index] if index < len(temperatures) else 0.0)
        reports.append(result.report.model_copy(update={"share": round(share, 4)}))
        degraded = degraded or result.degraded
        if result.database and database is None:
            database = result.database
        if result.series_year and not result.degraded:
            actual_year = result.series_year
        if result.note:
            (reasons if result.degraded else warnings).append(result.note)

    note = messages.say(
        locale,
        "source.note",
        planes=len(plant.planes),
        per_kwp=messages.num(locale, sum(aggregate)),
    )
    if warnings:
        note = f"{note} {' '.join(dict.fromkeys(warnings))}"
    return (
        SourceInfo(
            provider="estimation" if degraded else "pvgis",
            database=database,
            year=actual_year,
            planes=reports,
            degraded=degraded,
            reason=" ".join(dict.fromkeys(reasons)) if degraded else None,
            note=note,
        ),
        aggregate,
        temperature,
    )


def _consumption(
    spec,
    *,
    year: int,
    latitude: float,
    longitude: float,
    locale: messages.Locale = messages.DEFAULT_LOCALE,
) -> consumption_module.ConsumptionProfile:
    if spec.mode == "csv":
        if not spec.csv_text or not spec.csv_text.strip():
            raise consumption_module.ConsumptionError("Aucun fichier de consommation n'a été fourni.")
        return consumption_module.parse_csv(
            spec.csv_text,
            year=year,
            latitude=latitude,
            longitude=longitude,
            unit=spec.csv_unit,
            annual_kwh=spec.annual_kwh,
            has_header=spec.csv_has_header,
            locale=locale,
        )
    annual = spec.annual_kwh or consumption_module.DEFAULT_ANNUAL_KWH
    if spec.mode == "annual":
        return consumption_module.flat_profile(annual, year)
    return consumption_module.synthetic_profile(
        annual,
        year=year,
        electric_heating=spec.profile.electric_heating,
        work_from_home=spec.profile.work_from_home,
        night_water_heater=spec.profile.night_water_heater,
        occupants=spec.profile.occupants,
    )


def _tariff(
    spec,
    *,
    option_id: str,
    kva: int,
    year: int,
    slots: list,
    temperature: list[float],
    load: list[float],
) -> tuple[TariffInfo, list[float], float]:
    chosen = tariffs.option(option_id)
    if kva not in chosen.subscription:
        # A 18 kVA Base subscriber does not exist any more: compare on the closest power the option
        # offers, and let the UI show which one was used.
        above = [value for value in chosen.kva_choices if value >= kva]
        kva = above[0] if above else chosen.kva_choices[-1]
    subscription = tariffs.subscription_eur_per_year(option_id, kva)
    colours = None
    tempo_days = None
    if option_id == "tempo":
        colours = tariffs.tempo_colours(year, _daily_mean_temperature(year, temperature))
        tempo_days = {
            colour: sum(1 for value in colours if value == colour) for colour in tariffs.TEMPO_COLOURS
        }
    prices = tariffs.hourly_prices(
        option_id,
        kva,
        year=year,
        slots=slots,
        preset=spec.hc_preset,
        custom_hours=spec.custom_hc_hours,
        colours=colours,
    )
    baseline_energy = sum(value * price for value, price in zip(load, prices, strict=False))
    if option_id == "tempo":
        hc = sorted(tariffs.TEMPO_HC_HOURS)
    elif option_id == "hphc":
        hc = sorted(tariffs.hc_hours(spec.hc_preset, 1, spec.custom_hc_hours))
    else:
        hc = []
    info = TariffInfo(
        option=option_id,
        label=chosen.label,
        kva=kva,
        subscription_eur_per_year=subscription,
        injection_price_eur_per_kwh=spec.injection_price_eur_per_kwh,
        effective_date=tariffs.EFFECTIVE_DATE,
        hc_hours=hc,
        tempo_days=tempo_days,
        baseline_bill_eur=round(baseline_energy + subscription, 2),
        baseline_energy_eur=round(baseline_energy, 2),
    )
    return info, prices, subscription


def _scenario_out(scenario: simulation.Scenario, verdict: Verdict = "sans", note: str = "") -> ScenarioOut:
    return ScenarioOut(
        kwc=scenario.kwc,
        battery_kwh=scenario.battery_kwh,
        production_kwh=scenario.production_kwh,
        consumption_kwh=scenario.consumption_kwh,
        self_consumed_kwh=scenario.self_consumed_kwh,
        pv_covered_kwh=scenario.pv_covered_kwh,
        injected_kwh=scenario.injected_kwh,
        imported_kwh=scenario.imported_kwh,
        self_consumption_rate=scenario.self_consumption_rate,
        coverage_rate=scenario.coverage_rate,
        autonomy_rate=scenario.autonomy_rate,
        clipped_kwh=scenario.clipped_kwh,
        bill_without_eur=scenario.bill_without_eur,
        bill_with_eur=scenario.bill_with_eur,
        injection_revenue_eur=scenario.injection_revenue_eur,
        subscription_eur_per_year=scenario.subscription_eur_per_year,
        savings_eur=scenario.savings_eur,
        battery_discharged_kwh=scenario.battery_discharged_kwh,
        battery_cycles=scenario.battery_cycles,
        battery_grid_charge_kwh=scenario.battery_grid_charge_kwh,
        economics=EconomicsOut(
            capex_eur=scenario.economics.capex_eur,
            annual_savings_eur=scenario.economics.annual_savings_eur,
            payback_years=scenario.economics.payback_years,
            npv_eur=scenario.economics.npv_eur,
            lcoe_eur_per_kwh=scenario.economics.lcoe_eur_per_kwh,
            co2_avoided_kg_per_year=scenario.economics.co2_avoided_kg_per_year,
        ),
        verdict=verdict,
        verdict_note=note,
    )


def _quote(
    spec,
    *,
    year: int,
    pv_per_kwp: list[float],
    load: list[float],
    prices: list[float],
    subscription: float,
    settings: simulation.StudySettings,
    baseline_bill: float,
    best: simulation.Scenario,
    recommended: ScenarioOut,
    locale: messages.Locale = messages.DEFAULT_LOCALE,
) -> QuoteOut:
    """The user's own quote, dispatched hour by hour at its price, and set beside the study's pick.

    Nothing about the simulation changes: same weather, same load, same tariff. Only the capital cost
    is the quote's, which is the whole point — the study's model prices a *size*, a quote prices a
    *job*, and what a user wants to know is whether the job is worth it.
    """
    scenario, _ = simulation.evaluate(
        year=year,
        pv_kwh_per_kwp=pv_per_kwp,
        load=load,
        prices=prices,
        subscription_eur=subscription,
        kwc=spec.kwc,
        battery_kwh=spec.battery_kwh,
        settings=settings,
        baseline_bill=baseline_bill,
        capex_override=spec.price_eur,
    )

    price_per_kwc = spec.price_eur / spec.kwc if spec.kwc > 0 else 0.0
    # The model's price for the same configuration, so the comparison is not a size difference in
    # disguise: the fixed part and the battery are spread over the quote's own kilowatts.
    market_per_kwc = (
        (settings.fixed_cost_eur + spec.battery_kwh * settings.battery_capex_per_kwh) / spec.kwc
        + settings.capex_per_kwc
        if spec.kwc > 0
        else 0.0
    )
    verdict, note = simulation.quote_verdict(
        scenario,
        best,
        price_per_kwc=price_per_kwc,
        market_per_kwc=market_per_kwc,
        horizon_years=settings.horizon_years,
        locale=locale,
    )
    quote_payback = scenario.economics.payback_years
    best_payback = best.economics.payback_years
    gap_years = (
        quote_payback - best_payback
        if quote_payback is not None and best_payback is not None
        else None
    )

    return QuoteOut(
        price_eur=round(spec.price_eur, 0),
        price_per_kwc_eur=round(price_per_kwc, 0),
        market_price_per_kwc_eur=round(market_per_kwc, 0),
        market_gap_pct=round((price_per_kwc / market_per_kwc - 1) * 100, 1)
        if market_per_kwc > 0
        else 0.0,
        kwc=scenario.kwc,
        battery_kwh=scenario.battery_kwh,
        scenario=_scenario_out(scenario, verdict, note),
        best=recommended,
        capex_gap_eur=round(scenario.economics.capex_eur - best.economics.capex_eur, 0),
        npv_gap_eur=round(scenario.economics.npv_eur - best.economics.npv_eur, 0),
        payback_gap_years=round(gap_years, 1) if gap_years is not None else None,
        verdict=verdict,
        verdict_note=note,
    )


async def run(request: StudyRequest) -> StudyResponse:
    """The whole study: production, hourly dispatch, sizing grid, charts and verdicts."""
    source, pv_per_kwp, temperature = await _production(
        request.location, request.plant, request.year, locale=request.locale
    )
    year = source.year
    slots = grid(year)

    profile = _consumption(
        request.consumption,
        year=year,
        latitude=request.location.latitude,
        longitude=request.location.longitude,
        locale=request.locale,
    )
    tariff_info, prices, subscription = _tariff(
        request.tariff,
        option_id=request.tariff.option,
        kva=request.tariff.kva,
        year=year,
        slots=slots,
        temperature=temperature,
        load=profile.values,
    )

    baseline_bill = tariff_info.baseline_bill_eur
    settings = simulation.StudySettings(
        horizon_years=request.cost.horizon_years,
        discount_rate_pct=request.cost.discount_rate_pct,
        price_escalation_pct=request.cost.price_escalation_pct,
        degradation_pct=simulation.DEFAULT_PANEL_DEGRADATION_PCT,
        om_pct=request.cost.om_pct_per_year,
        capex_per_kwc=request.cost.capex_per_kwc,
        fixed_cost_eur=request.cost.fixed_cost_eur,
        battery_capex_per_kwh=request.cost.battery_capex_per_kwh,
        arbitrage=request.battery.arbitrage,
        flexible_share=request.consumption.flexible_share,
        round_trip_efficiency=request.battery.round_trip_efficiency,
        depth_of_discharge=request.battery.depth_of_discharge,
        inverter_kw=request.plant.inverter_kw,
        injection_price_eur_per_kwh=(
            request.tariff.injection_price_eur_per_kwh if request.tariff.injection_contract else 0.0
        ),
        injection_surcharge_eur_per_year=(
            tariffs.INJECTION_SURCHARGE_EUR_PER_YEAR if request.tariff.injection_contract else 0.0
        ),
    )

    sizes = _sizes(request.sizing, request.plant.usable_area_m2)
    batteries = _batteries(request.sizing.battery_options)
    if len(sizes) * len(batteries) > MAX_SCENARIOS:
        batteries = [value for value in batteries if value in {0.0, max(batteries)}][:2]

    scenarios: list[simulation.Scenario] = []
    for kwc in sizes:
        for battery_kwh in batteries:
            scenario, _ = simulation.evaluate(
                year=year,
                pv_kwh_per_kwp=pv_per_kwp,
                load=profile.values,
                prices=prices,
                subscription_eur=subscription,
                kwc=kwc,
                battery_kwh=battery_kwh,
                settings=settings,
                baseline_bill=baseline_bill,
            )
            scenarios.append(scenario)

    recommended = simulation.recommend(scenarios, request.sizing.criterion)
    battery_kwc = _battery_reference_kwc(
        sizes, pv_per_kwp, profile.annual_kwh, recommended.kwc
    )
    same_size = {scenario.battery_kwh: scenario for scenario in scenarios if scenario.kwc == battery_kwc}
    reference = same_size.get(0.0)
    if reference is None:
        reference, _ = simulation.evaluate(
            year=year,
            pv_kwh_per_kwp=pv_per_kwp,
            load=profile.values,
            prices=prices,
            subscription_eur=subscription,
            kwc=battery_kwc,
            battery_kwh=0.0,
            settings=settings,
            baseline_bill=baseline_bill,
        )

    rows: list[BatteryRowOut] = []
    best_battery: float | None = None
    best_npv = reference.economics.npv_eur
    for battery_kwh in batteries:
        scenario = same_size.get(battery_kwh)
        if scenario is None:
            continue
        extra_capex = battery_kwh * settings.battery_capex_per_kwh
        verdict, note = simulation.battery_verdict(
            scenario, reference, extra_capex, locale=request.locale
        )
        extra_savings = scenario.savings_eur - reference.savings_eur
        rows.append(
            BatteryRowOut(
                battery_kwh=battery_kwh,
                extra_savings_eur=round(extra_savings, 2),
                extra_capex_eur=round(extra_capex, 2),
                payback_years=round(extra_capex / extra_savings, 1) if extra_savings > 0 else None,
                self_consumption_rate=scenario.self_consumption_rate,
                coverage_rate=scenario.coverage_rate,
                cycles_per_year=scenario.battery_cycles,
                verdict=verdict,
                note=note,
            )
        )
        if battery_kwh > 0 and scenario.economics.npv_eur > best_npv:
            best_npv = scenario.economics.npv_eur
            best_battery = battery_kwh

    battery_analysis = BatteryAnalysisOut(
        reference_kwc=battery_kwc,
        rows=rows,
        best_kwh=best_battery,
        verdict=next((row.verdict for row in rows if row.battery_kwh == recommended.battery_kwh), "sans"),
        note=next((row.note for row in rows if row.battery_kwh == recommended.battery_kwh), ""),
    )

    chosen, dispatch = simulation.evaluate(
        year=year,
        pv_kwh_per_kwp=pv_per_kwp,
        load=profile.values,
        prices=prices,
        subscription_eur=subscription,
        kwc=recommended.kwc,
        battery_kwh=recommended.battery_kwh,
        settings=settings,
        baseline_bill=baseline_bill,
        keep_series=True,
    )

    quote_out: QuoteOut | None = None
    if request.quote is not None:
        quote_out = _quote(
            request.quote,
            year=year,
            pv_per_kwp=pv_per_kwp,
            load=profile.values,
            prices=prices,
            subscription=subscription,
            settings=settings,
            baseline_bill=baseline_bill,
            best=chosen,
            recommended=_scenario_out(chosen),
            locale=request.locale,
        )

    comparison: list[TariffComparisonOut] = []
    for option_id in ("base", "hphc", "tempo"):
        try:
            info, option_prices, option_subscription = _tariff(
                request.tariff,
                option_id=option_id,
                kva=request.tariff.kva,
                year=year,
                slots=slots,
                temperature=temperature,
                load=profile.values,
            )
        except tariffs.TariffError:
            continue
        alternative, _ = simulation.evaluate(
            year=year,
            pv_kwh_per_kwp=pv_per_kwp,
            load=profile.values,
            prices=option_prices,
            subscription_eur=option_subscription,
            kwc=recommended.kwc,
            battery_kwh=recommended.battery_kwh,
            settings=settings,
            baseline_bill=info.baseline_bill_eur,
        )
        comparison.append(
            TariffComparisonOut(
                option=option_id,
                label=info.label,
                kva=info.kva,
                subscription_eur_per_year=info.subscription_eur_per_year,
                bill_without_eur=info.baseline_bill_eur,
                bill_with_eur=alternative.bill_with_eur,
                savings_eur=alternative.savings_eur,
                hc_hours=info.hc_hours,
            )
        )

    return StudyResponse(
        source=source,
        consumption=ConsumptionInfo(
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
        ),
        tariff=tariff_info,
        recommended=_scenario_out(chosen),
        quote=quote_out,
        scenarios=[_scenario_out(scenario) for scenario in scenarios],
        battery=battery_analysis,
        tariff_comparison=comparison,
        monthly=[
            MonthOut(**month) for month in simulation.monthly_profile(year, dispatch)
        ],
        typical_days=[
            TypicalDayOut(**day) for day in simulation.typical_days(year, dispatch)
        ],
        settings={
            "capex_per_kwc": settings.capex_per_kwc,
            "fixed_cost_eur": settings.fixed_cost_eur,
            "battery_capex_per_kwh": settings.battery_capex_per_kwh,
            "horizon_years": settings.horizon_years,
            "discount_rate_pct": settings.discount_rate_pct,
            "price_escalation_pct": settings.price_escalation_pct,
            "om_pct_per_year": settings.om_pct,
            "injection_price_eur_per_kwh": settings.injection_price_eur_per_kwh,
            "inverter_kw": settings.inverter_kw,
            "system_losses_pct": request.plant.system_losses_pct,
        },
    )


async def preview(request: ProductionRequest) -> ProductionPreview:
    """Annual and monthly production for 1 kWc — what the form shows while the user moves a slider."""
    source, pv_per_kwp, _ = await _production(
        request.location, request.plant, request.year, locale=request.locale
    )
    monthly = monthly_sums(source.year, pv_per_kwp)
    annual = sum(monthly)
    return ProductionPreview(
        source=source,
        annual_kwh_per_kwp=round(annual, 1),
        monthly_kwh_per_kwp=monthly,
        best_month_kwh_per_kwp=max(monthly) if monthly else 0.0,
        worst_month_kwh_per_kwp=min(monthly) if monthly else 0.0,
    )
