"""Hourly dispatch, bills, sizing grid and the economics of one study.

The dispatch is deliberately simple and transparent: each hour, the PV output covers the load
directly, what is left over charges the battery, then leaves for the grid; what the load still misses
comes out of the battery, then from the grid. Grid charging exists but is opt-in and follows one
deployed rule — fill up during the cheapest hour of a day whose dearest hour costs at least twice as
much, which is what a Tempo subscriber can do with tomorrow's colour — rather than an optimal
arbitrage the customer would have to reproduce every night. Losses are a round-trip efficiency split
evenly between charge and discharge, and the depth of discharge caps how much of the nameplate
capacity is usable.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

# kg CO2eq avoided per kWh of PV production: the French mix (RTE, 2023, ~52 gCO2eq/kWh).
GRID_CARBON_INTENSITY = 0.052

# A home battery is replaced once in a 25-year study; cells are rated for 10 to 15 years, and the
# replacement costs less than the first install because only the pack changes.
BATTERY_LIFE_YEARS = 12
BATTERY_REPLACEMENT_COST_FACTOR = 0.7

DEFAULT_HORIZON_YEARS = 25
DEFAULT_DISCOUNT_RATE_PCT = 4.0
DEFAULT_PRICE_ESCALATION_PCT = 2.0
DEFAULT_PANEL_DEGRADATION_PCT = 0.5
DEFAULT_OM_PCT = 1.0


@dataclass
class Battery:
    capacity_kwh: float = 0.0
    depth_of_discharge: float = 0.9
    round_trip_efficiency: float = 0.90
    # Tempo subscribers learn tomorrow's colour the day before, so a battery can be filled from the
    # grid during the cheapest hours of a day whose expensive hours cost several times more. Without
    # it, a battery only ever stores the sun, which is what most studies assume.
    arbitrage: bool = False

    @property
    def usable_kwh(self) -> float:
        return max(0.0, self.capacity_kwh) * self.depth_of_discharge

    @property
    def charge_power_kw(self) -> float:
        return self.capacity_kwh * 0.5

    @property
    def discharge_power_kw(self) -> float:
        return self.capacity_kwh * 0.5


@dataclass
class Dispatch:
    """The hourly flows of one simulation, and the yearly totals a study reports."""

    production: list[float]
    consumption: list[float]
    imported: list[float]
    injected: list[float]
    charged: list[float]
    discharged: list[float]
    direct: list[float]
    grid_charged: list[float]
    soc: list[float]
    clipped: float = 0.0

    @property
    def production_kwh(self) -> float:
        return sum(self.production)

    @property
    def consumption_kwh(self) -> float:
        return sum(self.consumption)

    @property
    def self_consumed_kwh(self) -> float:
        return self.production_kwh - sum(self.injected)

    @property
    def grid_charged_kwh(self) -> float:
        return sum(self.grid_charged)

    @property
    def pv_covered_kwh(self) -> float:
        """Load served without the grid.

        Energy pulled from the grid to fill the battery is part of `imported`, so it is subtracted:
        a battery that arbitrages on red days would otherwise report a negative coverage.
        """
        return self.consumption_kwh - (self.imported_kwh - self.grid_charged_kwh)

    @property
    def imported_kwh(self) -> float:
        return sum(self.imported)

    @property
    def injected_kwh(self) -> float:
        return sum(self.injected)

    @property
    def discharged_kwh(self) -> float:
        return sum(self.discharged)

    @property
    def battery_throughput_kwh(self) -> float:
        return sum(self.charged)


def shift_load(daily_load: list[float], daily_pv: list[float], share: float) -> list[float]:
    """Move a share of a day's consumption into the hours the array overproduces most.

    `share` of the day's energy is taken out of every hour proportionally, then poured back into the
    hours with the largest PV headroom, capped by it — a washing machine, a dishwasher or a water
    heater timer does exactly this. The total is unchanged, so a study that compares scenarios with
    and without the setting compares like with like.
    """
    total = sum(daily_load)
    if share <= 0 or total <= 0:
        return daily_load
    share = min(0.8, share)
    reduced = [value * (1.0 - share) for value in daily_load]
    headroom = [max(0.0, daily_pv[hour] - reduced[hour]) for hour in range(24)]
    leftover = total * share
    shifted = list(reduced)
    for hour in sorted(range(24), key=lambda index: headroom[index], reverse=True):
        if leftover <= 1e-9:
            break
        take = min(leftover, headroom[hour])
        if take <= 0:
            continue
        shifted[hour] += take
        leftover -= take
    if leftover > 1e-9:
        # No sun to move it under: the energy goes back where it came from.
        restored = leftover / total
        for hour in range(24):
            shifted[hour] += daily_load[hour] * restored
    return shifted


def simulate(
    *,
    pv_kwh_per_kwp: list[float],
    kwc: float,
    load: list[float],
    prices: list[float],
    battery: Battery | None = None,
    inverter_kw: float | None = None,
    flexible_share: float = 0.0,
    keep_series: bool = False,
) -> tuple[Dispatch, float]:
    """Run one year hour by hour; returns the dispatch and the energy bill in € (subscription aside)."""
    if flexible_share > 0:
        shifted: list[float] = []
        for start in range(0, len(load), 24):
            window_load = load[start : start + 24]
            window_pv = [pv_kwh_per_kwp[start + offset] * kwc for offset in range(len(window_load))]
            shifted.extend(shift_load(window_load, window_pv, flexible_share))
        load = shifted
    battery = battery or Battery(0.0)
    usable = battery.usable_kwh
    eta = math.sqrt(max(0.1, min(1.0, battery.round_trip_efficiency)))
    charge_limit = battery.charge_power_kw
    discharge_limit = battery.discharge_power_kw
    soc = 0.0

    # The cheapest and dearest hour of each day, for the arbitrage rule.
    arbitrage = battery.arbitrage and usable > 0
    day_min: list[float] = []
    day_max: list[float] = []
    if arbitrage:
        day_min = [0.0] * len(prices)
        day_max = [0.0] * len(prices)
        for start in range(0, len(prices), 24):
            window = prices[start : start + 24]
            low, high = min(window), max(window)
            for offset in range(len(window)):
                day_min[start + offset] = low
                day_max[start + offset] = high

    production: list[float] = []
    imported: list[float] = []
    injected: list[float] = []
    charged: list[float] = []
    discharged: list[float] = []
    direct: list[float] = []
    grid_charged: list[float] = []
    soc_series: list[float] = []
    bill = 0.0
    clipped = 0.0

    for index in range(len(load)):
        produced = pv_kwh_per_kwp[index] * kwc
        if inverter_kw is not None and produced > inverter_kw:
            clipped += produced - inverter_kw
            produced = inverter_kw
        consumed = load[index]

        immediately = produced if produced < consumed else consumed
        surplus = produced - immediately
        deficit = consumed - immediately

        charge = 0.0
        if usable > 0 and surplus > 1e-9:
            charge = min(surplus, charge_limit, (usable - soc) / eta)
            if charge > 0:
                soc += charge * eta
                surplus -= charge

        release = 0.0
        grid_charge = 0.0
        if arbitrage and prices[index] <= day_min[index] * 1.05 and day_max[index] >= 2.0 * prices[index]:
            # The cheapest hour of a day whose dearest hour is twice as expensive: serve the load
            # from the grid at that cheap price and fill the battery for later, rather than spending
            # the stored energy now.
            grid_charge = min(charge_limit, (usable - soc) / eta)
            if grid_charge > 0:
                soc += grid_charge * eta
        elif usable > 0 and deficit > 1e-9 and soc > 1e-9:
            release = min(deficit, discharge_limit, soc * eta)
            if release > 0:
                soc -= release / eta
                deficit -= release

        if soc < 1e-9:
            soc = 0.0
        imported_kwh = deficit + grid_charge
        bill += imported_kwh * prices[index]

        production.append(produced)
        imported.append(imported_kwh)
        injected.append(surplus)
        charged.append(charge)
        discharged.append(release)
        direct.append(immediately)
        grid_charged.append(grid_charge)
        if keep_series:
            soc_series.append(soc)

    dispatch = Dispatch(
        production=production,
        consumption=list(load),
        imported=imported,
        injected=injected,
        charged=charged,
        discharged=discharged,
        direct=direct,
        grid_charged=grid_charged,
        soc=soc_series,
        clipped=clipped,
    )
    return dispatch, bill


@dataclass
class Economics:
    capex_eur: float
    annual_savings_eur: float
    payback_years: float | None
    npv_eur: float
    lcoe_eur_per_kwh: float | None
    co2_avoided_kg_per_year: float


@dataclass
class Scenario:
    kwc: float
    battery_kwh: float
    production_kwh: float
    consumption_kwh: float
    self_consumed_kwh: float
    pv_covered_kwh: float
    injected_kwh: float
    imported_kwh: float
    self_consumption_rate: float
    coverage_rate: float
    autonomy_rate: float
    clipped_kwh: float
    bill_without_eur: float
    bill_with_eur: float
    injection_revenue_eur: float
    subscription_eur_per_year: float
    savings_eur: float
    battery_discharged_kwh: float
    battery_cycles: float
    battery_grid_charge_kwh: float
    economics: Economics
    verdict: str = ""
    notes: list[str] = field(default_factory=list)


def economics_of(
    *,
    capex_eur: float,
    annual_savings_eur: float,
    annual_production_kwh: float,
    horizon_years: int,
    discount_rate_pct: float,
    price_escalation_pct: float,
    degradation_pct: float,
    om_pct: float,
    replacement_eur: float = 0.0,
    battery_life_years: int = 12,
) -> Economics:
    discount = discount_rate_pct / 100.0
    escalation = price_escalation_pct / 100.0
    degradation = degradation_pct / 100.0
    om = capex_eur * om_pct / 100.0

    # A battery does not last twenty-five years: one replacement inside the horizon is what a
    # household should budget for, so it is a discounted cash outflow in the year it happens.
    replacements = []
    year = battery_life_years
    while replacement_eur > 0 and year < horizon_years:
        replacements.append(year)
        year += battery_life_years

    npv = -capex_eur
    discounted_energy = 0.0
    discounted_costs = capex_eur
    for year in range(1, horizon_years + 1):
        factor = (1.0 + discount) ** year
        savings = annual_savings_eur * ((1.0 + escalation) * (1.0 - degradation)) ** year
        npv += (savings - om) / factor
        discounted_costs += om / factor
        discounted_energy += annual_production_kwh * (1.0 - degradation) ** year / factor
        if year in replacements:
            npv -= replacement_eur / factor
            discounted_costs += replacement_eur / factor

    net_savings = annual_savings_eur - om
    payback = capex_eur / net_savings if net_savings > 0 else None
    lcoe = discounted_costs / discounted_energy if discounted_energy > 0 else None
    return Economics(
        capex_eur=round(capex_eur, 2),
        annual_savings_eur=round(annual_savings_eur, 2),
        payback_years=round(payback, 2) if payback is not None else None,
        npv_eur=round(npv, 2),
        lcoe_eur_per_kwh=round(lcoe, 4) if lcoe is not None else None,
        co2_avoided_kg_per_year=round(annual_production_kwh * GRID_CARBON_INTENSITY, 1),
    )


def monthly_profile(year: int, dispatch: Dispatch) -> list[dict[str, float]]:
    """Twelve buckets of the flows a study charts, in kWh."""
    from api.solar.timeseries import month_slot_ranges

    buckets: list[dict[str, float]] = []
    for start, stop in month_slot_ranges(year):
        buckets.append(
            {
                "production": round(sum(dispatch.production[start:stop]), 1),
                "consumption": round(sum(dispatch.consumption[start:stop]), 1),
                "self_consumed": round(
                    sum(dispatch.production[start:stop]) - sum(dispatch.injected[start:stop]), 1
                ),
                "injected": round(sum(dispatch.injected[start:stop]), 1),
                "imported": round(sum(dispatch.imported[start:stop]), 1),
                "discharged": round(sum(dispatch.discharged[start:stop]), 1),
            }
        )
    return buckets


def typical_days(year: int, dispatch: Dispatch) -> list[dict[str, object]]:
    """One averaged 24-hour day per month: load, production, battery discharge, grid flows."""
    from api.solar.timeseries import month_lengths

    days = month_lengths(year)
    result: list[dict[str, object]] = []
    offset = 0
    for month, day_count in enumerate(days):
        series = {
            "production": [0.0] * 24,
            "consumption": [0.0] * 24,
            "discharged": [0.0] * 24,
            "imported": [0.0] * 24,
            "injected": [0.0] * 24,
        }
        for day in range(day_count):
            for hour in range(24):
                index = offset + day * 24 + hour
                series["production"][hour] += dispatch.production[index] / day_count
                series["consumption"][hour] += dispatch.consumption[index] / day_count
                series["discharged"][hour] += dispatch.discharged[index] / day_count
                series["imported"][hour] += dispatch.imported[index] / day_count
                series["injected"][hour] += dispatch.injected[index] / day_count
        result.append(
            {
                "month": month + 1,
                "production": [round(value, 3) for value in series["production"]],
                "consumption": [round(value, 3) for value in series["consumption"]],
                "discharged": [round(value, 3) for value in series["discharged"]],
                "imported": [round(value, 3) for value in series["imported"]],
                "injected": [round(value, 3) for value in series["injected"]],
            }
        )
        offset += day_count * 24
    return result


@dataclass
class StudySettings:
    horizon_years: int = DEFAULT_HORIZON_YEARS
    discount_rate_pct: float = DEFAULT_DISCOUNT_RATE_PCT
    price_escalation_pct: float = DEFAULT_PRICE_ESCALATION_PCT
    degradation_pct: float = DEFAULT_PANEL_DEGRADATION_PCT
    om_pct: float = DEFAULT_OM_PCT
    capex_per_kwc: float = 1950.0
    # Everything a quote charges whatever the size: connection, paperwork, scaffolding, the fixed
    # part of the labour. Without it, a strict NPV would always prefer the smallest array.
    fixed_cost_eur: float = 1200.0
    battery_capex_per_kwh: float = 800.0
    arbitrage: bool = False
    flexible_share: float = 0.0
    round_trip_efficiency: float = 0.90
    depth_of_discharge: float = 0.9
    inverter_kw: float | None = None
    injection_price_eur_per_kwh: float = 0.011
    injection_surcharge_eur_per_year: float = 0.0


def evaluate(
    *,
    year: int,
    pv_kwh_per_kwp: list[float],
    load: list[float],
    prices: list[float],
    subscription_eur: float,
    kwc: float,
    battery_kwh: float,
    settings: StudySettings,
    baseline_bill: float,
    keep_series: bool = False,
    capex_override: float | None = None,
) -> tuple[Scenario, Dispatch]:
    """One (kWc, battery) pair, priced against the user's tariff.

    `capex_override` prices a quote: the user's own total, instead of the cost model's
    `fixed + kWc × €/kWc + kWh × €/kWh`.
    """
    dispatch, energy_bill = simulate(
        pv_kwh_per_kwp=pv_kwh_per_kwp,
        kwc=kwc,
        load=load,
        prices=prices,
        battery=(
            Battery(
                battery_kwh,
                depth_of_discharge=settings.depth_of_discharge,
                round_trip_efficiency=settings.round_trip_efficiency,
                arbitrage=settings.arbitrage,
            )
            if battery_kwh > 0
            else None
        ),
        inverter_kw=settings.inverter_kw,
        flexible_share=settings.flexible_share,
        keep_series=keep_series,
    )
    injection_surcharge = settings.injection_surcharge_eur_per_year
    injected_revenue = dispatch.injected_kwh * settings.injection_price_eur_per_kwh
    bill_with = energy_bill + subscription_eur + injection_surcharge - injected_revenue
    savings = baseline_bill - bill_with

    capex = (
        capex_override
        if capex_override is not None
        else settings.fixed_cost_eur + kwc * settings.capex_per_kwc + battery_kwh * settings.battery_capex_per_kwh
    )
    economics = economics_of(
        capex_eur=capex,
        annual_savings_eur=savings,
        annual_production_kwh=dispatch.production_kwh,
        horizon_years=settings.horizon_years,
        discount_rate_pct=settings.discount_rate_pct,
        price_escalation_pct=settings.price_escalation_pct,
        degradation_pct=settings.degradation_pct,
        om_pct=settings.om_pct,
        replacement_eur=battery_kwh * settings.battery_capex_per_kwh * BATTERY_REPLACEMENT_COST_FACTOR,
        battery_life_years=BATTERY_LIFE_YEARS,
    )

    # Equivalent full cycles count on the nameplate capacity, which is what a datasheet quotes.
    cycles = dispatch.discharged_kwh / battery_kwh if battery_kwh > 0 else 0.0
    scenario = Scenario(
        kwc=round(kwc, 2),
        battery_kwh=round(battery_kwh, 2),
        production_kwh=round(dispatch.production_kwh, 1),
        consumption_kwh=round(dispatch.consumption_kwh, 1),
        self_consumed_kwh=round(dispatch.self_consumed_kwh, 1),
        pv_covered_kwh=round(dispatch.pv_covered_kwh, 1),
        injected_kwh=round(dispatch.injected_kwh, 1),
        imported_kwh=round(dispatch.imported_kwh, 1),
        self_consumption_rate=round(
            dispatch.self_consumed_kwh / dispatch.production_kwh, 4
        )
        if dispatch.production_kwh > 0
        else 0.0,
        coverage_rate=round(dispatch.pv_covered_kwh / dispatch.consumption_kwh, 4)
        if dispatch.consumption_kwh > 0
        else 0.0,
        autonomy_rate=round(dispatch.pv_covered_kwh / dispatch.consumption_kwh, 4)
        if dispatch.consumption_kwh > 0
        else 0.0,
        clipped_kwh=round(dispatch.clipped, 1),
        bill_without_eur=round(baseline_bill, 2),
        bill_with_eur=round(bill_with, 2),
        injection_revenue_eur=round(injected_revenue, 2),
        subscription_eur_per_year=round(subscription_eur + injection_surcharge, 2),
        savings_eur=round(savings, 2),
        battery_discharged_kwh=round(dispatch.discharged_kwh, 1),
        battery_cycles=round(cycles, 1),
        battery_grid_charge_kwh=round(sum(dispatch.grid_charged), 1),
        economics=economics,
    )
    return scenario, dispatch


def battery_verdict(scenario: Scenario, reference: Scenario, battery_capex_eur: float) -> tuple[str, str]:
    """Whether the battery pays for itself, and why, in one sentence each."""
    extra_savings = scenario.savings_eur - reference.savings_eur
    if battery_capex_eur <= 0:
        return ("sans", "Aucune batterie retenue.")
    if extra_savings <= 0:
        return (
            "defavorable",
            "La batterie ne réduit pas la facture ici : le solaire est déjà entièrement consommé dans l'heure.",
        )
    payback = battery_capex_eur / extra_savings
    gained = scenario.self_consumed_kwh - reference.self_consumed_kwh
    note = (
        f"{gained:.0f} kWh de solaire supplémentaires consommés par an, "
        f"{scenario.battery_cycles:.0f} cycles par an."
    )
    if payback <= 8:
        return ("pertinente", f"Retour sur investissement en {payback:.1f} ans. {note}")
    if payback <= 15:
        return ("a_arbitrer", f"Retour sur investissement en {payback:.1f} ans, proche de la durée de vie. {note}")
    return ("non_pertinente", f"Retour sur investissement en {payback:.0f} ans, trop long. {note}")


def _fr(value: float) -> str:
    """A number as French reads it: thousands grouped by a narrow no-break space, a real minus sign."""
    grouped = f"{value:,.0f}".replace(",", "\u202f")

    return grouped.replace("-", "\u2212")


def quote_verdict(
    quote: Scenario,
    best: Scenario,
    *,
    price_per_kwc: float,
    market_per_kwc: float,
    horizon_years: int,
) -> tuple[str, str]:
    """Whether a quote the user already holds is worth signing, and why, in one sentence.

    The price is the quote's own; the rest — production, self-consumption, bill — is simulated
    exactly as the study's scenarios are. A quote that pays for itself is judged against the best
    configuration the study found, named in the sentence: a 6 kWc quote compared with a 2 kWc
    recommendation is not a difference of price, and the reader must be able to see which is which.
    """
    gap = quote.economics.npv_eur - best.economics.npv_eur
    over = market_per_kwc > 0 and price_per_kwc > market_per_kwc * 1.05
    share = abs(price_per_kwc - market_per_kwc) / market_per_kwc * 100 if market_per_kwc > 0 else 0.0
    price_note = (
        f"{_fr(price_per_kwc)} €/kWc, soit {_fr(share)} % "
        f"{'de plus' if over else 'de moins'} que le prix de référence du modèle "
        f"({_fr(market_per_kwc)} €/kWc)."
        if market_per_kwc > 0
        else f"{_fr(price_per_kwc)} €/kWc."
    )
    battery = f" et {best.battery_kwh:.0f} kWh de batterie" if best.battery_kwh > 0 else ""
    reference = f"la configuration recommandée ({best.kwc:.0f} kWc{battery})"
    payback = f"{quote.economics.payback_years:.1f} ans" if quote.economics.payback_years else None

    if quote.economics.npv_eur < 0:
        return (
            "defavorable",
            f"À ce prix, le devis ne se rembourse pas sur {horizon_years} ans : "
            f"{_fr(quote.economics.npv_eur)} € de valeur nette sur la durée de vie. {price_note}",
        )

    if not over and gap >= 0:
        return (
            "pertinente",
            f"Ce devis fait au moins aussi bien que {reference} "
            f"({_fr(gap)} € de valeur nette). {price_note}",
        )

    if payback is None:
        return (
            "a_arbitrer",
            f"Le retour sur investissement dépasse l'horizon de {horizon_years} ans, pour "
            f"{_fr(gap)} € de valeur nette de moins que {reference}. {price_note}",
        )

    if over:
        return (
            "a_arbitrer",
            f"Rentable en {payback}, mais {gap:+.0f} € de valeur nette de moins que {reference}. "
            f"{price_note} Demandez une contre-offre à puissance égale.",
        )

    return (
        "a_arbitrer",
        f"Rentable en {payback}, {gap:+.0f} € de valeur nette de moins que {reference}. "
        f"{price_note}",
    )


def recommend(scenarios: list[Scenario], criterion: str = "npv") -> Scenario:
    """The scenario to put forward, by the criterion the user asked for.

    `npv` is the honest default: over the horizon, which size makes the most money. `payback` suits
    a user who wants the fastest break-even. `coverage` maximises the self-consumed energy but only
    among the scenarios that still pay for themselves, so it never recommends a money pit.
    """
    if criterion == "payback":
        candidates = [item for item in scenarios if item.economics.payback_years is not None]
        pool = candidates or scenarios
        return min(
            pool,
            key=lambda item: (item.economics.payback_years or 1e9, -item.economics.npv_eur, -item.kwc),
        )
    if criterion == "coverage":
        viable = [item for item in scenarios if item.economics.npv_eur >= 0]
        pool = viable or scenarios
        return max(pool, key=lambda item: (item.pv_covered_kwh, item.economics.npv_eur))
    return max(
        scenarios,
        key=lambda item: (
            item.economics.npv_eur,
            -item.battery_kwh,
            -item.kwc,
            item.savings_eur,
        ),
    )
