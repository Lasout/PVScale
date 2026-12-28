"""The sentences the domain writes for a reader, in the language the request asked for.

The numbers come from the study; only the words live here. One catalog, keyed by message then by
locale, so a third language is a column to fill in and nothing else — no format string is assembled
anywhere in the domain, and no locale leaks into the arithmetic.

    say("en", "battery.payback", payback="6,2")

A message this catalog does not know falls back to French rather than raising: a missing translation
must degrade the sentence, never the study.
"""

from __future__ import annotations

from typing import Literal

Locale = Literal["fr", "en"]
DEFAULT_LOCALE: Locale = "fr"
LOCALES: tuple[Locale, ...] = ("fr", "en")


def resolve_locale(value: str | None) -> Locale:
    """The locale a caller meant: `fr-FR`, `en-GB` and `en` all resolve; anything else is French."""
    if not value:
        return DEFAULT_LOCALE

    primary = value.split(",")[0].split(";")[0].strip().lower().split("-")[0]

    return "en" if primary == "en" else "fr"


def num(locale: Locale, value: float, digits: int = 0) -> str:
    """A number the way the locale reads it: `2 333` in French, `2,333` in English."""
    if locale == "en":
        return f"{value:,.{digits}f}"

    grouped = f"{value:,.{digits}f}".replace(",", "\u202f")

    return grouped.replace("-", "\u2212")


MESSAGES: dict[str, dict[Locale, str]] = {
    # --- the battery's own verdict -------------------------------------------------------------
    "battery.none": {
        "fr": "Aucune batterie retenue.",
        "en": "No battery kept in the recommendation.",
    },
    "battery.futile": {
        "fr": "La batterie ne réduit pas la facture ici : le solaire est déjà entièrement consommé dans l'heure.",
        "en": "The battery does not lower the bill here: the solar is already used as it is produced.",
    },
    "battery.detail": {
        "fr": "{gained} kWh de solaire supplémentaires consommés par an, {cycles} cycles par an.",
        "en": "{gained} kWh of extra solar used on site per year, {cycles} cycles a year.",
    },
    "battery.payback": {
        "fr": "Retour sur investissement en {payback} ans.",
        "en": "Paid back in {payback} years.",
    },
    "battery.payback_near": {
        "fr": "Retour sur investissement en {payback} ans, proche de la durée de vie.",
        "en": "Paid back in {payback} years, close to the battery's own life.",
    },
    "battery.payback_far": {
        "fr": "Retour sur investissement en {payback} ans, trop long.",
        "en": "Paid back in {payback} years, far too long.",
    },
    # --- the quote's verdict -------------------------------------------------------------------
    "quote.unpayable": {
        "fr": (
            "À ce prix, le devis ne se rembourse pas sur {horizon} ans : {npv} € de valeur nette "
            "sur la durée de vie. {price}"
        ),
        "en": (
            "At this price the quote never pays for itself over {horizon} years: {npv} € of net "
            "present value across its life. {price}"
        ),
    },
    "quote.better": {
        "fr": "Ce devis fait au moins aussi bien que {reference} ({gap} € de valeur nette). {price}",
        "en": "This quote does at least as well as {reference} ({gap} € of net present value). {price}",
    },
    "quote.beyond": {
        "fr": (
            "Le retour sur investissement dépasse l'horizon de {horizon} ans, pour {gap} € de "
            "valeur nette de moins que {reference}. {price}"
        ),
        "en": (
            "Payback runs past the {horizon}-year horizon, for {gap} € less net present value than "
            "{reference}. {price}"
        ),
    },
    "quote.dearer": {
        "fr": (
            "Rentable en {payback}, mais {gap} € de valeur nette de moins que {reference}. {price} "
            "Demandez une contre-offre à puissance égale."
        ),
        "en": (
            "Paid back in {payback}, but {gap} € less net present value than {reference}. {price} "
            "Ask for a counter-offer at the same size."
        ),
    },
    "quote.behind": {
        "fr": "Rentable en {payback}, {gap} € de valeur nette de moins que {reference}. {price}",
        "en": "Paid back in {payback}, {gap} € less net present value than {reference}. {price}",
    },
    "quote.price_over": {
        "fr": "{price} €/kWc, soit {share} % de plus que le prix de référence du modèle ({market} €/kWc).",
        "en": "{price} €/kWc, {share} % above the cost model's reference ({market} €/kWc).",
    },
    "quote.price_under": {
        "fr": "{price} €/kWc, soit {share} % de moins que le prix de référence du modèle ({market} €/kWc).",
        "en": "{price} €/kWc, {share} % below the cost model's reference ({market} €/kWc).",
    },
    "quote.price_plain": {
        "fr": "{price} €/kWc.",
        "en": "{price} €/kWc.",
    },
    "quote.reference": {
        "fr": "la configuration recommandée ({size})",
        "en": "the recommended configuration ({size})",
    },
    "quote.size_battery": {
        "fr": "{kwc} kWc et {battery} kWh de batterie",
        "en": "{kwc} kWc and {battery} kWh of battery",
    },
    "quote.size": {
        "fr": "{kwc} kWc",
        "en": "{kwc} kWc",
    },
    # --- why PVGIS could not answer ----------------------------------------------------------
    "pvgis.maintenance": {
        "fr": "PVGIS est en maintenance : le service redirige vers sa page d'indisponibilité.",
        "en": "PVGIS is down for maintenance: the service redirects to its outage page.",
    },
    "pvgis.unreachable": {
        "fr": "PVGIS est injoignable depuis ce poste.",
        "en": "PVGIS cannot be reached from this machine.",
    },
    "pvgis.throttled": {
        "fr": "PVGIS limite le débit (30 requêtes/s) : réessayez dans un instant.",
        "en": "PVGIS is rate-limiting (30 requests a second): try again in a moment.",
    },
    "pvgis.overloaded": {
        "fr": "PVGIS est surchargé : réessayez dans un instant.",
        "en": "PVGIS is overloaded: try again in a moment.",
    },
    "pvgis.refused": {
        "fr": "PVGIS a refusé la requête.",
        "en": "PVGIS refused the request.",
    },
    "pvgis.unreadable": {
        "fr": "La série horaire renvoyée par PVGIS est illisible.",
        "en": "The hourly series PVGIS returned cannot be read.",
    },
    "pvgis.no_series": {
        "fr": "La réponse de PVGIS ne contient pas de série horaire.",
        "en": "The PVGIS answer carries no hourly series.",
    },
    # --- where the production came from -------------------------------------------------------
    "source.note": {
        "fr": "{planes} plan(s), {per_kwp} kWh/kWc en moyenne pondérée pour 1 kWc installé.",
        "en": "{planes} roof plane(s), {per_kwp} kWh/kWc weighted average per installed kWc.",
    },
    # --- what a consumption export made the reader do -----------------------------------------
    "consumption.unit_guessed": {
        "fr": "Unité déduite du fichier : {unit}. Vérifiez-la si le résultat paraît faux.",
        "en": "Unit read from the file: {unit}. Check it if the result looks wrong.",
    },
    "consumption.repeated": {
        "fr": (
            "Le fichier couvre {days} jours : le profil a été répété sur l'année ({annual} kWh/an "
            "estimés). Saisissez votre consommation annuelle pour plus de précision."
        ),
        "en": (
            "The file covers {days} days: the profile was repeated across the year ({annual} kWh a "
            "year, estimated). Enter your yearly consumption for more precision."
        ),
    },
    "consumption.holes": {
        "fr": (
            "Certaines heures du fichier manquaient : elles ont été complétées par le profil moyen "
            "des mêmes heures."
        ),
        "en": (
            "Some hours were missing from the file: they were filled with the average profile for "
            "those hours."
        ),
    },
}


def reason(locale: Locale, code: str, fallback: str) -> str:
    """A failure's own sentence: the catalogue's if it knows the code, the caller's if it does not.

    Codes rather than prose in the catalog: the French sentence an operator reads in the logs and the
    English one a reader sees must not be coupled by string matching.
    """
    key = f"pvgis.{code}"

    if key not in MESSAGES:
        return fallback

    return say(locale, key)


def say(locale: Locale, key: str, **params: object) -> str:
    """One message, in `locale`, with its blanks filled."""
    entry = MESSAGES.get(key)

    if entry is None:
        raise KeyError(f"unknown message: {key}")

    template = entry.get(locale) or entry[DEFAULT_LOCALE]

    return template.format(**params)
