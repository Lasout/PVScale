/**
 * The formatting of the solar sizing screens, in the locale the page speaks.
 *
 * Every helper takes the locale last and defaults to French, so a call that predates the language
 * switch still renders exactly what it rendered before. `Intl.NumberFormat("fr-FR")` already groups
 * thousands with a narrow no-break space (U+202F) and sets a no-break space (U+00A0) before a
 * percent sign; the helpers below keep those characters and only add the missing pieces, so a value
 * never breaks across two lines. The English conventions differ where a reader expects it: commas
 * between thousands, a dot before the decimals, `€` ahead of the figure, no space before `%`, `Jan`
 * and a twelve-hour clock. Everything here is a pure function: safe to call while the server renders
 * a page.
 */

import { DEFAULT_LOCALE } from "@/i18n/locale";
import type { Locale } from "@/i18n/locale";

/** No-break space, used between a number and its unit, in both languages. */
const NBSP = "\u00a0";

/** Typographic minus (U+2212): the one a French amount is written with, and the one kept here. */
const MINUS = "\u2212";

/** What a formatter shows when it has nothing to show. */
const NONE = "\u2014";

/** The `Intl` locale behind each of the app's languages. */
const INTL_LOCALE: Record<Locale, string> = { fr: "fr-FR", en: "en-GB" };

/** Formatters are immutable, so one instance per locale and precision is kept for the whole page. */
const decimalFormats = new Map<string, Intl.NumberFormat>();

const decimal = (digits: number, locale: Locale): Intl.NumberFormat => {
  const key = `${locale}:${String(digits)}`;
  const cached = decimalFormats.get(key);

  if (cached !== undefined) {
    return cached;
  }

  const created = new Intl.NumberFormat(INTL_LOCALE[locale], {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

  decimalFormats.set(key, created);

  return created;
};

/** Keeps a caller-supplied precision inside what `Intl` accepts, falling back to `fallback`. */
const precision = (digits: number | undefined, fallback: number): number => {
  const value = digits ?? fallback;

  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.min(3, Math.max(0, Math.trunc(value)));
};

/** A negative zero is a zero: it must not print as an expense. */
const normalize = (v: number): number => (Object.is(v, -0) ? 0 : v);

/** Formats a plain number, grouped, with the locale's decimal separator. */
export const formatNumber = (v: number, digits = 0, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  return decimal(precision(digits, 0), locale).format(normalize(v));
};

/**
 * Formats an energy amount: `"12 345 kWh"` in French, `"12,345 kWh"` in English. Without an explicit
 * precision, 10 000 and above get no decimals and anything below 100 keeps one, so a small value
 * never reads as zero.
 */
export const formatKwh = (v: number, digits?: number, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  const magnitude = Math.abs(v);
  const automatic = magnitude >= 10_000 ? 0 : magnitude < 100 ? 1 : 0;

  return `${formatNumber(v, precision(digits, automatic), locale)}${NBSP}kWh`;
};

/**
 * Formats an energy amount for a chart axis: `"12,3 MWh"` above 10 000, else `"845 kWh"`.
 *
 * A tick below 10 that is not a whole number keeps one decimal: a day profile's axis steps by
 * 0.5 kWh, and two ticks both labelled `1 kWh` would read as a mistake.
 */
export const formatKwhAxis = (v: number, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  if (Math.abs(v) >= 10_000) {
    const megawattHours = v / 1000;
    const digits = Math.abs(megawattHours) >= 100 ? 0 : 1;

    return `${formatNumber(megawattHours, digits, locale)}${NBSP}MWh`;
  }

  const digits = Number.isInteger(v) || Math.abs(v) >= 10 ? 0 : 1;

  return `${formatNumber(v, digits, locale)}${NBSP}kWh`;
};

/**
 * Formats an amount of money: `"1 234 €"`, `"−512 €"` when negative. A French amount carries its
 * symbol after the figure and the English one ahead of it, as each is written at home.
 */
export const formatEur = (v: number, digits = 0, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  const raw = decimal(precision(digits, 0), locale).format(normalize(v));
  const negative = raw.startsWith("-");
  const amount = negative ? raw.slice(1) : raw;

  // English puts the symbol ahead of the figure and the sign ahead of the symbol: `−€512`.
  if (locale === "en") {
    return `${negative ? MINUS : ""}€${amount}`;
  }

  return `${negative ? MINUS : ""}${amount}${NBSP}€`;
};

/** Formats a variation of money with an explicit sign: `"+1 234 €"`, `"−512 €"`, `"0 €"`. */
export const formatEurSigned = (v: number, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(v) || v === 0) {
    return formatEur(v, 0, locale);
  }

  return `${v > 0 ? "+" : MINUS}${formatEur(Math.abs(v), 0, locale)}`;
};

/** Formats a 0-1 ratio as a percentage: `"62 %"` in French, `"62%"` in English. */
export const formatPct = (v: number, digits = 0, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  const figure = formatNumber(v * 100, precision(digits, 0), locale);

  return locale === "en" ? `${figure}%` : `${figure}${NBSP}%`;
};

/** Formats a duration in years: `"8,4 ans"` / `"8.4 years"`, `"> 40 ans"` / `"> 40 years"`. */
export const formatYears = (v: number | null, locale: Locale = DEFAULT_LOCALE): string => {
  if (v === null || !Number.isFinite(v)) {
    return NONE;
  }

  const unit = locale === "en" ? "years" : "ans";

  if (v > 40) {
    return `>${NBSP}40${NBSP}${unit}`;
  }

  // French takes the singular below two years, and an empty gauge must not read "0,0 ans". English
  // keeps the plural there ("0 years"), which is why only the French branch names a singular.
  if (Math.abs(v) < 1) {
    return locale === "en" ? `0${NBSP}${unit}` : `0${NBSP}an`;
  }

  return `${formatNumber(v, Math.abs(v) >= 10 ? 0 : 1, locale)}${NBSP}${unit}`;
};

/** Formats a peak power: `"6 kWc"` in French, `"6 kWp"` in English. */
export const formatKw = (v: number, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  const digits = Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1;

  return `${formatNumber(v, digits, locale)}${NBSP}${locale === "en" ? "kWp" : "kWc"}`;
};

/** Formats a battery capacity in kilowatt-hours: `"0 kWh"`, `"5 kWh"`. */
export const formatKwhCapacity = (v: number, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  return `${formatNumber(v, 0, locale)}${NBSP}kWh`;
};

/** The abbreviated month names, January first, in the locale's own form. */
const MONTHS: Record<Locale, readonly string[]> = {
  fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

/** Turns a 1-based month number into its abbreviation: `1` is `"janv."`, `12` is `"déc."`. */
export const monthShort = (m: number, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(m)) {
    return "";
  }

  // Anything out of range wraps instead of printing `undefined` on an axis.
  const index = (((Math.trunc(m) - 1) % 12) + 12) % 12;

  return MONTHS[locale][index] ?? "";
};

/** One day formatter per locale: a printed study names its date once, but a page may print two. */
const dayFormats = new Map<Locale, Intl.DateTimeFormat>();

/**
 * Formats a calendar day: `"12 mars 2026"` in French, `"12 March 2026"` in English. The month is
 * spelled out because a printed study is read away from the page that named it, where `12/03` and
 * `03/12` are the same three digits.
 */
export const formatDate = (value: Date, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(value.getTime())) {
    return NONE;
  }

  const cached = dayFormats.get(locale);

  if (cached !== undefined) {
    return cached.format(value);
  }

  const created = new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  dayFormats.set(locale, created);

  return created.format(value);
};

/**
 * Turns an hour of the day into a clock label: `13` is `"13 h"` in French and `"1 pm"` in English,
 * whose clock reads twelve hours with the half of the day named.
 */
export const hourLabel = (h: number, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(h)) {
    return NONE;
  }

  const hour = Math.trunc(h);

  if (locale === "fr") {
    return `${hour}${NBSP}h`;
  }

  const onTwelve = hour % 12 === 0 ? 12 : hour % 12;

  return `${onTwelve}${NBSP}${hour < 12 ? "am" : "pm"}`;
};
