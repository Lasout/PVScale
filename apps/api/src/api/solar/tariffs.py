"""The official French regulated tariffs, as data.

Everything here is TTC and comes from the grids in force on 1 August 2026: CRE délibération
n°2026-147 of 15 July 2026 (Annexe B, barèmes) and the ODRÉ open-data CSVs the CRE publishes for the
same grid. The app shows `EFFECTIVE_DATE` and `SOURCES` next to every price it uses, so a stale
grid is visible instead of silently wrong: a new grid is a data edit here, nowhere else.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

EFFECTIVE_DATE = "2026-08-01"
EFFECTIVE_FROM = date(2026, 8, 1)
NEXT_REVISION = "2027-02-01"

SOURCES = (
    {
        "label": "CRE — délibération n°2026-147 du 15 juillet 2026 (tarifs réglementés de vente)",
        "url": "https://www.cre.fr/fileadmin/Documents/Deliberations/2026/260715_2026-147_TRVE.pdf",
    },
    {
        "label": "CRE — barèmes HT de la même délibération (annexe B)",
        "url": "https://www.cre.fr/fileadmin/Documents/Deliberations/2026/260715_2026-147_TRVE_Annexe_B.pdf",
    },
    {
        "label": "CRE / ODRÉ — grilles TTC en open data (option Base, HPHC, Tempo)",
        "url": "https://www.data.gouv.fr/datasets/historique-des-tarifs-reglementes-de-vente-delectricite-pour-les-consommateurs-residentiels",
    },
    {
        "label": "Médiateur national de l'énergie — heures creuses, nouveaux horaires au 1er décembre 2026",
        "url": "https://www.energie-info.fr/heures-creuses-de-nouveaux-horaires-a-partir-du-1er-novembre-2026/",
    },
)

# The surplus an eligible self-consumption installation sells back: EDF OA at 11 €/MWh, indexed
# +2 %/year, and only while the spot price is positive or zero. Used as the default injection price.
INJECTION_EUR_PER_KWH = 0.011
INJECTION_INDEXATION_PCT = 2.0
# Whether the surplus is declared at all: a self-consumption contract with injection adds this to the
# annual subscription.
INJECTION_SURCHARGE_EUR_PER_YEAR = 9.84
# Abolished for any complete grid-connection request filed from 5 June 2026 (arrêté du 1er juin 2026):
# there is no prime à l'autoconsommation left to subtract from a payback.
PRIME_AUTOCONSO_EUR_PER_KWC = 0.0

# Observed 2026 market ranges, shown as hints in the UI and used as defaults. Not regulated prices:
# Hello Watt (November 2026) for the ranges, Observ'ER 2025 (2,15 €/Wc HT for a 3 kWc) for the centre
# of the market. `DEFAULT_CAPEX_PER_KWC` plus the fixed cost lands mid-range at 3, 6 and 9 kWc.
CAPEX_HINT = {
    "3": (6000.0, 10500.0, 7500.0),
    "6": (10000.0, 16000.0, 13800.0),
    "9": (13000.0, 21000.0, 20100.0),
}
DEFAULT_CAPEX_PER_KWC = 2100.0
DEFAULT_BATTERY_CAPEX_PER_KWH = 800.0

HC_PRESETS = {
    "nuit_23_07": "23 h – 7 h (horaires Enedis depuis décembre 2026)",
    "nuit_22_06": "22 h – 6 h (ancien réglage le plus courant)",
    "reforme_enedis": "23 h – 7 h l'hiver, 2 h l'après-midi l'été (réforme 2026)",
    "nuit_12_14": "23 h – 5 h et 12 h – 14 h (double plage)",
    "custom": "Horaires saisis à la main",
}

TEMPO_HC_HOURS = tuple(range(22, 24)) + tuple(range(0, 6))
TEMPO_COLOURS = ("blue", "white", "red")
TEMPO_DAY_COUNTS = {"red": 22, "white": 43}


@dataclass(frozen=True)
class Option:
    """One tariff option: a subscription per kVA and one or more energy prices."""

    id: str
    label: str
    description: str
    # Energy price by kVA band, in €/kWh TTC. `base` has one price per band.
    energy: dict[str, dict[str, float]]
    subscription: dict[int, float]
    hc_fixed: bool
    kva_choices: tuple[int, ...]


BASE = Option(
    id="base",
    label="Tarif Bleu — option Base",
    description="Un prix unique du kWh. L'option est en extinction : elle n'est plus proposée à un "
    "nouveau raccordement au-delà de 6 kVA (les 9 à 36 kVA ne sont maintenus qu'aux compteurs "
    "incompatibles).",
    energy={"3-6": {"flat": 0.2001}, "9-15": {"flat": 0.1985}},
    subscription={3: 145.76, 6: 190.81, 9: 239.84, 12: 286.86, 15: 330.57},
    hc_fixed=False,
    # 9 to 15 kVA still have a published price for customers who keep them, but the comparison is
    # drawn for a new subscription, so only what a new customer can actually buy is offered.
    kva_choices=(3, 6),
)

HPHC = Option(
    id="hphc",
    label="Tarif Bleu — option Heures creuses",
    description="8 heures creuses par jour, fixées par Enedis pour chaque point de raccordement.",
    energy={"all": {"hc": 0.1589, "hp": 0.2142}},
    subscription={
        3: 145.76,
        6: 190.81,
        9: 239.84,
        12: 286.86,
        15: 330.57,
        18: 375.80,
        24: 473.16,
        30: 561.43,
        36: 650.69,
    },
    hc_fixed=False,
    kva_choices=(3, 6, 9, 12, 15, 18, 24, 30, 36),
)

TEMPO = Option(
    id="tempo",
    label="Tarif Bleu — option Tempo",
    description="300 jours bleus, 43 blancs, 22 rouges ; les heures creuses Tempo sont fixées à 22 h – 6 h.",
    energy={
        "blue": {"hc": 0.1356, "hp": 0.1654},
        "white": {"hc": 0.1536, "hp": 0.1921},
        "red": {"hc": 0.1615, "hp": 0.7295},
    },
    subscription={
        6: 189.98,
        9: 237.34,
        12: 283.21,
        15: 325.28,
        18: 369.49,
        24: 460.41,
        30: 552.48,
        36: 649.02,
    },
    hc_fixed=True,
    kva_choices=(6, 9, 12, 15, 18, 24, 30, 36),
)

OPTIONS: dict[str, Option] = {option.id: option for option in (BASE, HPHC, TEMPO)}


class TariffError(ValueError):
    """The requested option and subscribed power do not exist in the grid."""


def option(option_id: str) -> Option:
    try:
        return OPTIONS[option_id]
    except KeyError as error:
        raise TariffError(f"Option tarifaire inconnue : {option_id}") from error


def subscription_eur_per_year(option_id: str, kva: int) -> float:
    chosen = option(option_id)
    if kva not in chosen.subscription:
        raise TariffError(
            f"{chosen.label} n'existe pas en {kva} kVA. Puissances disponibles : "
            + ", ".join(str(value) for value in chosen.kva_choices)
            + " kVA."
        )
    return chosen.subscription[kva]


def _band(option_id: str, kva: int) -> str:
    if option_id == "base":
        return "3-6" if kva <= 6 else "9-15"
    return "all"


def hc_hours(preset: str, month: int, custom: list[int] | None = None) -> tuple[int, ...]:
    """The eight Heures Creuses hours of a day, as 0-23 hours."""
    if preset not in HC_PRESETS:
        raise TariffError(
            f"Plage d'heures creuses inconnue : {preset}. Plages disponibles : "
            + ", ".join(HC_PRESETS)
        )
    if preset == "custom":
        hours = tuple(sorted({hour % 24 for hour in (custom or []) if 0 <= hour <= 23}))
        if len(hours) != 8:
            raise TariffError(
                "Une plage d'heures creuses personnalisée doit comporter exactement 8 heures "
                f"(reçu : {len(hours)})."
            )
        return hours
    if preset == "nuit_22_06":
        return tuple(range(22, 24)) + tuple(range(0, 6))
    if preset == "nuit_12_14":
        return (23, 0, 1, 2, 3, 4, 12, 13)
    if preset == "reforme_enedis":
        # Since 1 December 2026: at least five consecutive night hours between 23 h and 7 h, and two
        # to three hours moved to the afternoon in summer. Exact slots stay per meter, so this is a
        # labelled scenario rather than a rule.
        if month in (4, 5, 6, 7, 8, 9, 10):
            return (23, 0, 1, 2, 3, 4, 12, 13)
        return tuple(range(23, 24)) + tuple(range(0, 7))
    return tuple(range(23, 24)) + tuple(range(0, 7))


def tempo_colours(year: int, daily_mean_temperature: list[float]) -> list[str]:
    """A plausible Tempo calendar for `year`.

    The DSO calls a red day when the national load is about to spike, which in France means a cold
    snap. Ranked on the daily mean temperature of the site's own weather year, the 22 coldest
    weekdays between 1 November and 31 March become red, the next 43 white, and the rest blue —
    Sundays stay blue, as the rules require. It is a scenario, not the published calendar, and the
    app says so.
    """
    days = len(daily_mean_temperature)
    colours = ["blue"] * days
    candidates: list[tuple[float, int]] = []
    for day in range(days):
        moment = date.fromordinal(date(year, 1, 1).toordinal() + day)
        if moment.month not in (1, 2, 3, 11, 12):
            continue
        if moment.weekday() >= 5:
            continue
        candidates.append((daily_mean_temperature[day], day))
    candidates.sort()
    for _, day in candidates[: TEMPO_DAY_COUNTS["red"]]:
        colours[day] = "red"
    for _, day in candidates[TEMPO_DAY_COUNTS["red"] :][: TEMPO_DAY_COUNTS["white"]]:
        colours[day] = "white"
    return colours


def hourly_prices(
    option_id: str,
    kva: int,
    *,
    year: int,
    slots: list,
    preset: str,
    custom_hours: list[int] | None,
    colours: list[str] | None,
) -> list[float]:
    """The energy price of every hour slot, in €/kWh TTC."""
    chosen = option(option_id)
    band = _band(option_id, kva)
    prices: list[float] = []
    for slot in slots:
        hour = slot.hour
        day = (slot.date() - date(year, 1, 1)).days
        if option_id == "tempo":
            colour = colours[day] if colours is not None else "blue"
            part = "hc" if hour in TEMPO_HC_HOURS else "hp"
            prices.append(chosen.energy[colour][part])
        elif option_id == "hphc":
            part = "hc" if hour in hc_hours(preset, slot.month, custom_hours) else "hp"
            prices.append(chosen.energy[band][part])
        else:
            prices.append(chosen.energy[band]["flat"])
    return prices


def is_current(today: date | None = None) -> bool:
    """Whether the grid this app carries is still the one in force.

    A tariff grid is revised twice a year, and a stale one is worse than no app: the check is
    exported so the UI can say "grille à mettre à jour" instead of presenting old prices as current.
    """
    return (today or date.today()) < date.fromisoformat(NEXT_REVISION)


def catalog() -> dict:
    """What the web app needs to draw the tariff picker."""
    return {
        "effective_date": EFFECTIVE_DATE,
        "is_current": is_current(),
        "next_revision": NEXT_REVISION,
        "sources": list(SOURCES),
        "injection": {
            "eur_per_kwh": INJECTION_EUR_PER_KWH,
            "indexation_pct": INJECTION_INDEXATION_PCT,
            "surcharge_eur_per_year": INJECTION_SURCHARGE_EUR_PER_YEAR,
            "note": "Tarif EDF OA de 11 €/MWh sur le surplus, indexé sur l'inflation, versé les jours "
            "de prix spot positif ou nul.",
        },
        "prime_autoconsommation_eur_per_kwc": PRIME_AUTOCONSO_EUR_PER_KWC,
        "market": {
            "capex_per_kwc_default": DEFAULT_CAPEX_PER_KWC,
            "battery_per_kwh_default": DEFAULT_BATTERY_CAPEX_PER_KWH,
            "capex_hints": {key: list(value) for key, value in CAPEX_HINT.items()},
        },
        "hc_presets": [{"id": key, "label": label} for key, label in HC_PRESETS.items()],
        "options": [
            {
                "id": item.id,
                "label": item.label,
                "description": item.description,
                "kva": list(item.kva_choices),
                "subscription": {str(kva): value for kva, value in item.subscription.items()},
                "energy": item.energy,
                "hc_fixed": item.hc_fixed,
            }
            for item in OPTIONS.values()
        ],
    }
