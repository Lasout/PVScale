/**
 * French formatting for the solar sizing screens.
 *
 * `Intl.NumberFormat("fr-FR")` already groups thousands with a narrow no-break space (U+202F) and
 * sets a no-break space (U+00A0) before a percent sign; the helpers below keep those characters and
 * only add the missing pieces, so a value never breaks across two lines. Everything here is a pure
 * function: safe to call while the server renders a page.
 */

/** No-break space, used between a number and its unit. */
const NBSP = "\u00a0";

/** Typographic minus (U+2212), the one a French amount is written with. */
const MINUS = "\u2212";

/** What a formatter shows when it has nothing to show. */
const NONE = "\u2014";

/** Formatters are immutable, so one instance per precision is kept for the whole page. */
const decimalFormats = new Map<number, Intl.NumberFormat>();

const decimal = (digits: number): Intl.NumberFormat => {
  const cached = decimalFormats.get(digits);

  if (cached !== undefined) {
    return cached;
  }

  const created = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

  decimalFormats.set(digits, created);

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

/** Formats a plain number, grouped and with a French decimal comma. */
export const formatNumber = (v: number, digits = 0): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  return decimal(precision(digits, 0)).format(normalize(v));
};

/**
 * Formats an energy amount: `"12 345 kWh"`. Without an explicit precision, 10 000 and above get no
 * decimals and anything below 100 keeps one, so a small value never reads as zero.
 */
export const formatKwh = (v: number, digits?: number): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  const magnitude = Math.abs(v);
  const automatic = magnitude >= 10_000 ? 0 : magnitude < 100 ? 1 : 0;

  return `${formatNumber(v, precision(digits, automatic))}${NBSP}kWh`;
};

/**
 * Formats an energy amount for a chart axis: `"12,3 MWh"` above 10 000, else `"845 kWh"`.
 *
 * A tick below 10 that is not a whole number keeps one decimal: a day profile's axis steps by
 * 0,5 kWh, and two ticks both labelled `1 kWh` would read as a mistake.
 */
export const formatKwhAxis = (v: number): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  if (Math.abs(v) >= 10_000) {
    const megawattHours = v / 1000;
    const digits = Math.abs(megawattHours) >= 100 ? 0 : 1;

    return `${formatNumber(megawattHours, digits)}${NBSP}MWh`;
  }

  const digits = Number.isInteger(v) || Math.abs(v) >= 10 ? 0 : 1;

  return `${formatNumber(v, digits)}${NBSP}kWh`;
};

/** Formats an amount of money: `"1 234 €"`, `"−512 €"` when negative. */
export const formatEur = (v: number, digits = 0): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  const amount = decimal(precision(digits, 0)).format(normalize(v));
  const signed = amount.startsWith("-") ? `${MINUS}${amount.slice(1)}` : amount;

  return `${signed}${NBSP}€`;
};

/** Formats a variation of money with an explicit sign: `"+1 234 €"`, `"−512 €"`, `"0 €"`. */
export const formatEurSigned = (v: number): string => {
  if (!Number.isFinite(v) || v === 0) {
    return formatEur(v);
  }

  return `${v > 0 ? "+" : MINUS}${formatEur(Math.abs(v))}`;
};

/** Formats a 0-1 ratio as a percentage: `"62 %"`. */
export const formatPct = (v: number, digits = 0): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  return `${formatNumber(v * 100, precision(digits, 0))}${NBSP}%`;
};

/** Formats a duration in years: `"8,4 ans"`, `"> 40 ans"`, `"—"` when unknown. */
export const formatYears = (v: number | null): string => {
  if (v === null || !Number.isFinite(v)) {
    return NONE;
  }

  if (v > 40) {
    return `>${NBSP}40${NBSP}ans`;
  }

  // French takes the singular below two years, and an empty gauge must not read "0,0 ans".
  if (Math.abs(v) < 1) {
    return `0${NBSP}an`;
  }

  return `${formatNumber(v, Math.abs(v) >= 10 ? 0 : 1)}${NBSP}ans`;
};

/** Formats a peak power in kilowatt-peak: `"6 kWc"`, `"6,5 kWc"`. */
export const formatKw = (v: number): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  const digits = Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1;

  return `${formatNumber(v, digits)}${NBSP}kWc`;
};

/** Formats a battery capacity in kilowatt-hours: `"0 kWh"`, `"5 kWh"`. */
export const formatKwhCapacity = (v: number): string => {
  if (!Number.isFinite(v)) {
    return NONE;
  }

  return `${formatNumber(v, 0)}${NBSP}kWh`;
};

/** The French abbreviated month names, January first. */
const MONTHS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
] as const;

/** Turns a 1-based month number into its abbreviation: `1` is `"janv."`, `12` is `"déc."`. */
export const monthShort = (m: number): string => {
  if (!Number.isFinite(m)) {
    return "";
  }

  // Anything out of range wraps instead of printing `undefined` on an axis.
  const index = (((Math.trunc(m) - 1) % 12) + 12) % 12;

  return MONTHS[index] ?? "";
};

/** Turns an hour of the day into a French clock label: `0` is `"0 h"`, `13` is `"13 h"`. */
export const hourLabel = (h: number): string => {
  if (!Number.isFinite(h)) {
    return NONE;
  }

  return `${Math.trunc(h)}${NBSP}h`;
};
