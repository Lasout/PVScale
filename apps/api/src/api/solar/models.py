"""The request and response shapes of the solar study API.

They are Pydantic models rather than dictionaries because the OpenAPI document is the web app's
contract: `bunx nx run fastapi-tanstack-start:gen-types` turns these into the TypeScript types the
form and the charts are written against, so a field renamed here fails the frontend's type-check
instead of rendering an empty chart.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

OptionId = Literal["base", "hphc", "tempo"]
ConsumptionMode = Literal["csv", "annual", "profile"]
CsvUnit = Literal["auto", "w", "kw", "wh", "kwh_step", "kwh_index"]
Verdict = Literal["pertinente", "a_arbitrer", "non_pertinente", "defavorable", "sans"]


class LocationSpec(BaseModel):
    latitude: float = Field(ge=-66.0, le=70.0, description="Latitude du site, en degrés décimaux.")
    longitude: float = Field(ge=-180.0, le=180.0, description="Longitude du site, en degrés décimaux.")
    label: str | None = Field(default=None, description="Adresse ou ville, pour l'affichage.")


class PlaneSpec(BaseModel):
    """One roof plane, for a roof that is not all in one piece."""

    tilt_deg: float | None = Field(
        default=30.0,
        ge=0.0,
        le=90.0,
        description="Inclinaison des panneaux depuis l'horizontale. `null` laisse PVGIS choisir l'optimum.",
    )
    azimuth_deg: float = Field(
        default=0.0,
        ge=-180.0,
        le=180.0,
        description="Orientation au sens PVGIS : 0 = sud, 90 = ouest, -90 = est, 180 = nord.",
    )
    share: float = Field(
        default=1.0,
        ge=0.0,
        le=1.0,
        description="Part de la puissance installée sur ce pan ; les parts sont normalisées entre elles.",
    )
    label: str | None = Field(default=None, description="Nom du pan, pour l'affichage.")


class PlantSpec(BaseModel):
    """The array itself, whatever the number of roof planes: two pitches add their production."""

    planes: list[PlaneSpec] = Field(
        default_factory=lambda: [PlaneSpec()],
        min_length=1,
        max_length=6,
        description="Un pan par inclinaison et orientation. Leur production s'additionne.",
    )
    system_losses_pct: float = Field(default=14.0, ge=0.0, le=45.0, description="Pertes système PVGIS.")
    mounting: Literal["building", "free"] = Field(
        default="free",
        description="`free` : panneaux sur support ventilé (le cas d'une pose en surimposition, et "
        "celui des tables PVGIS publiées). `building` : intégré au bâti, plus chaud, donc moins productif.",
    )
    inverter_kw: float | None = Field(
        default=None, ge=0.5, le=100.0, description="Puissance de l'onduleur : écrête la production."
    )
    usable_area_m2: float | None = Field(
        default=None, ge=2.0, le=2000.0, description="Surface de toiture disponible, pour borner la puissance."
    )


class ProfileOptions(BaseModel):
    electric_heating: bool = Field(default=False, description="Le logement est chauffé à l'électricité.")
    work_from_home: bool = Field(default=False, description="Présence en journée en semaine.")
    night_water_heater: bool = Field(default=False, description="Ballon d'eau chaude en heures creuses de nuit.")
    occupants: int = Field(default=2, ge=1, le=8)


class ConsumptionSpec(BaseModel):
    mode: ConsumptionMode = Field(
        default="profile",
        description="`csv` : un export du compteur. `annual` : la seule consommation annuelle. "
        "`profile` : un profil type reconstitué.",
    )
    annual_kwh: float | None = Field(
        default=None, ge=100.0, le=60000.0, description="Consommation annuelle, en kWh."
    )
    csv_text: str | None = Field(default=None, description="Contenu texte du fichier de consommation.")
    csv_unit: CsvUnit = Field(default="auto", description="Unité des valeurs du fichier.")
    csv_has_header: bool | None = Field(default=None, description="`null` : détection automatique.")
    flexible_share: float = Field(
        default=0.15,
        ge=0.0,
        le=0.6,
        description="Part de la consommation journalière déplaçable vers les heures ensoleillées "
        "(lave-linge, lave-vaisselle, ballon d'eau chaude, recharge).",
    )
    profile: ProfileOptions = Field(default_factory=ProfileOptions)


class TariffSpec(BaseModel):
    option: OptionId = Field(default="hphc", description="Option tarifaire du Tarif Bleu.")
    kva: int = Field(default=9, ge=3, le=36, description="Puissance souscrite, en kVA.")
    hc_preset: str = Field(default="nuit_23_07", description="Plage d'heures creuses retenue.")
    custom_hc_hours: list[int] | None = Field(
        default=None, description="Heures creuses saisies à la main, de 0 à 23."
    )
    injection_price_eur_per_kwh: float = Field(
        default=0.011, ge=0.0, le=1.0, description="Prix de revente du surplus, en €/kWh."
    )
    injection_contract: bool = Field(
        default=True,
        description="Le surplus est déclaré et vendu. La contribution de 9,84 €/an à "
        "l'abonnement s'applique dès qu'un contrat d'injection existe, quel que soit le prix.",
    )


class CostSpec(BaseModel):
    capex_per_kwc: float = Field(default=1950.0, ge=200.0, le=8000.0, description="Prix installé par kWc.")
    fixed_cost_eur: float = Field(
        default=1200.0,
        ge=0.0,
        le=8000.0,
        description="Part fixe du devis (raccordement, démarches, échafaudage), indépendante de la puissance.",
    )
    battery_capex_per_kwh: float = Field(default=800.0, ge=0.0, le=3000.0, description="Prix installé par kWh.")
    discount_rate_pct: float = Field(default=4.0, ge=0.0, le=20.0)
    price_escalation_pct: float = Field(default=2.0, ge=0.0, le=15.0)
    horizon_years: int = Field(default=25, ge=5, le=40)
    om_pct_per_year: float = Field(default=1.0, ge=0.0, le=5.0)


class BatterySettingsSpec(BaseModel):
    arbitrage: bool = Field(
        default=False,
        description="Autoriser la batterie à se charger sur le réseau aux heures les moins chères d'un "
        "jour dont les heures chères coûtent au moins le double (utile surtout en Tempo).",
    )
    round_trip_efficiency: float = Field(default=0.90, ge=0.6, le=1.0)
    depth_of_discharge: float = Field(default=0.90, ge=0.5, le=1.0)


class QuoteSpec(BaseModel):
    """A quote the user already holds: what it costs, and what it installs.

    The study prices its own grid from a cost model (€/kWc, a fixed part, €/kWh of battery). A quote
    is the opposite: the price is known, and the question is what that configuration is worth.
    """

    price_eur: float = Field(
        ge=500.0, le=300000.0, description="Prix total du devis, TTC, pose et raccordement compris."
    )
    kwc: float = Field(ge=0.3, le=100.0, description="Puissance crête des panneaux du devis.")
    battery_kwh: float = Field(
        default=0.0, ge=0.0, le=100.0, description="Capacité de la batterie du devis ; 0 : aucune."
    )


class SizingSpec(BaseModel):
    kwc_min: float = Field(default=1.0, ge=0.5, le=100.0)
    kwc_max: float = Field(default=12.0, ge=1.0, le=200.0)
    kwc_step: float = Field(default=1.0, ge=0.25, le=20.0)
    battery_options: list[float] = Field(
        default_factory=lambda: [0.0, 2.0, 4.0, 6.0, 10.0],
        description="Capacités de batterie comparées, en kWh.",
    )
    criterion: Literal["npv", "payback", "coverage"] = Field(
        default="npv",
        description="`npv` : la valeur sur la durée de vie. `payback` : le retour sur "
        "investissement le plus court. `coverage` : la couverture maximale parmi les tailles rentables.",
    )


class StudyRequest(BaseModel):
    location: LocationSpec
    plant: PlantSpec = Field(default_factory=PlantSpec)
    consumption: ConsumptionSpec = Field(default_factory=ConsumptionSpec)
    tariff: TariffSpec = Field(default_factory=TariffSpec)
    cost: CostSpec = Field(default_factory=CostSpec)
    sizing: SizingSpec = Field(default_factory=SizingSpec)
    battery: BatterySettingsSpec = Field(default_factory=BatterySettingsSpec)
    quote: QuoteSpec | None = Field(
        default=None,
        description="Le devis que l'utilisateur a déjà : il est alors évalué tel quel, à son prix "
        "et à sa puissance, en plus de la grille optimisée.",
    )
    year: int | None = Field(
        default=None, ge=2005, le=2023, description="Année météo PVGIS ; `null` prend l'année par défaut."
    )
    locale: Literal["fr", "en"] = Field(
        default="fr",
        description="Langue des phrases que le calcul rédige lui-même (verdicts, notes, "
        "avertissements de lecture). `fr` par défaut ; les nombres suivent la même langue.",
    )


class PlaneReport(BaseModel):
    """What one plane contributed, so a multi-pitch roof can show its arithmetic."""

    label: str | None = None
    tilt_deg: float
    azimuth_deg: float
    share: float
    annual_kwh_per_kwp: float
    optimal_angles: bool = False


class SourceInfo(BaseModel):
    provider: Literal["pvgis", "estimation"]
    database: str | None = None
    year: int
    planes: list[PlaneReport] = Field(default_factory=list)
    degraded: bool = False
    reason: str | None = Field(default=None, description="Pourquoi l'estimation locale a remplacé PVGIS.")
    note: str | None = None


class ConsumptionInfo(BaseModel):
    annual_kwh: float
    source: Literal["csv", "profile", "annual"]
    monthly_kwh: list[float]
    daily_kwh: list[float]
    detected_unit: str
    step_minutes: int
    days_covered: int
    period_start: str | None = None
    period_end: str | None = None
    hc_window: tuple[int, int] | None = None
    warnings: list[str] = Field(default_factory=list)


class TariffInfo(BaseModel):
    option: OptionId
    label: str
    kva: int
    subscription_eur_per_year: float
    injection_price_eur_per_kwh: float
    effective_date: str
    hc_hours: list[int] = Field(default_factory=list)
    tempo_days: dict[str, int] | None = None
    baseline_bill_eur: float
    baseline_energy_eur: float


class EconomicsOut(BaseModel):
    capex_eur: float
    annual_savings_eur: float
    payback_years: float | None
    npv_eur: float
    lcoe_eur_per_kwh: float | None
    co2_avoided_kg_per_year: float


class ScenarioOut(BaseModel):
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
    injection_revenue_eur: float = 0.0
    subscription_eur_per_year: float
    savings_eur: float
    battery_discharged_kwh: float
    battery_cycles: float
    battery_grid_charge_kwh: float = 0.0
    economics: EconomicsOut
    verdict: Verdict = "sans"
    verdict_note: str = ""


class MonthOut(BaseModel):
    production: float
    consumption: float
    self_consumed: float
    injected: float
    imported: float
    discharged: float


class TypicalDayOut(BaseModel):
    month: int
    production: list[float]
    consumption: list[float]
    discharged: list[float]
    imported: list[float]
    injected: list[float]


class BatteryRowOut(BaseModel):
    battery_kwh: float
    extra_savings_eur: float
    extra_capex_eur: float
    payback_years: float | None
    self_consumption_rate: float
    coverage_rate: float
    cycles_per_year: float
    verdict: Verdict
    note: str


class BatteryAnalysisOut(BaseModel):
    reference_kwc: float
    rows: list[BatteryRowOut]
    best_kwh: float | None = Field(default=None, description="La capacité de batterie au meilleur NPV.")
    verdict: Verdict
    note: str


class TariffComparisonOut(BaseModel):
    option: OptionId
    label: str
    kva: int
    subscription_eur_per_year: float
    bill_without_eur: float
    bill_with_eur: float
    savings_eur: float
    hc_hours: list[int] = Field(default_factory=list)


class ProductionPreview(BaseModel):
    source: SourceInfo
    annual_kwh_per_kwp: float
    monthly_kwh_per_kwp: list[float]
    best_month_kwh_per_kwp: float
    worst_month_kwh_per_kwp: float


class QuoteOut(BaseModel):
    """A quote, evaluated hour by hour, and set beside the configuration the study would pick."""

    price_eur: float
    price_per_kwc_eur: float
    market_price_per_kwc_eur: float = Field(
        description="Le prix par kWc du modèle de coût de l'étude, pour situer le devis."
    )
    market_gap_pct: float = Field(description="Écart du prix par kWc au modèle : +12 = 12 % plus cher.")
    kwc: float
    battery_kwh: float
    scenario: ScenarioOut
    best: ScenarioOut = Field(description="La configuration que l'étude recommande, à comparer.")
    capex_gap_eur: float = Field(
        description="Prix du devis moins le coût de la configuration recommandée."
    )
    npv_gap_eur: float = Field(description="Valeur du devis moins celle de la configuration recommandée.")
    payback_gap_years: float | None = Field(
        default=None, description="Années de retour de plus que la configuration recommandée."
    )
    verdict: Verdict
    verdict_note: str


class StudyResponse(BaseModel):
    source: SourceInfo
    consumption: ConsumptionInfo
    tariff: TariffInfo
    recommended: ScenarioOut
    scenarios: list[ScenarioOut]
    battery: BatteryAnalysisOut
    quote: QuoteOut | None = Field(
        default=None, description="Le devis évalué, quand la demande en portait un."
    )
    tariff_comparison: list[TariffComparisonOut] = Field(
        default_factory=list, description="La même installation évaluée sur chaque option tarifaire."
    )
    monthly: list[MonthOut]
    typical_days: list[TypicalDayOut]
    settings: dict[str, float | int | None]


class ProductionRequest(BaseModel):
    location: LocationSpec
    plant: PlantSpec = Field(default_factory=PlantSpec)
    year: int | None = Field(default=None, ge=2005, le=2023)
    locale: Literal["fr", "en"] = Field(
        default="fr", description="Langue des phrases que le calcul rédige lui-même."
    )


class LocationHit(BaseModel):
    label: str
    city: str | None = None
    postcode: str | None = None
    latitude: float
    longitude: float
    score: float | None = None
    source: str


class LocationSearchResponse(BaseModel):
    results: list[LocationHit]


class ConsumptionAnalyseRequest(BaseModel):
    csv_text: str
    year: int | None = Field(default=None, ge=2005, le=2035)
    location: LocationSpec = Field(default_factory=lambda: LocationSpec(latitude=46.6, longitude=2.4))
    csv_unit: CsvUnit = "auto"
    csv_has_header: bool | None = None
    annual_kwh: float | None = None
    locale: Literal["fr", "en"] = Field(
        default="fr", description="Langue des phrases que le calcul rédige lui-même."
    )


class ConsumptionAnalyseResponse(BaseModel):
    consumption: ConsumptionInfo
