/**
 * The app's translation band: what a component reads to speak the reader's language.
 *
 * `LOCALES`, `DEFAULT_LOCALE`, `Locale` and `resolveLocale` live in `./locale`, which formats
 * nothing and imports nothing; they are re-exported here so a component has one module to import.
 * The dictionaries are flat and typed against each other (`en.ts` satisfies the `Messages` the
 * French dictionary defines), and a formatter is created per locale, so nothing global is mutable:
 * two renders in two languages can run at once, as the server's and the browser's do.
 */

import {
  formatDate,
  formatEur,
  formatEurSigned,
  formatKwh,
  formatKwhAxis,
  formatKwhCapacity,
  formatKw,
  formatNumber,
  formatPct,
  formatYears,
  hourLabel,
  monthShort,
} from "@/components/format";

import { en } from "./en";
import { fr } from "./fr";
import type { Messages } from "./fr";
import { DEFAULT_LOCALE } from "./locale";
import type { Locale } from "./locale";

export {
  DEFAULT_LOCALE,
  LOCALES,
  cookieValue,
  isLocale,
  localeCookie,
  resolveLocale,
} from "./locale";
export type { Locale } from "./locale";

/** Every dictionary, one per locale the app ships. */
export const MESSAGES: Record<Locale, Messages> = { fr, en };

/** One key of a dictionary, dotted and namespaced by the part of the page it belongs to. */
export type MessageKey = keyof Messages;

/** The values a message's sentence varies in: `undefined` for a message that varies in nothing. */
export type MessageParams<K extends MessageKey> = Messages[K] extends (params: infer P) => string
  ? P
  : undefined;

/** The arguments `t` takes for one key: nothing, or the one bag of values the sentence fills. */
export type MessageArgs<K extends MessageKey> = MessageParams<K> extends undefined
  ? []
  : [params: MessageParams<K>];

/** The number formatters, each bound to one locale. */
export interface Formatters {
  readonly number: (value: number, digits?: number) => string;
  readonly eur: (value: number, digits?: number) => string;
  readonly eurSigned: (value: number) => string;
  readonly kwh: (value: number, digits?: number) => string;
  readonly kwhAxis: (value: number) => string;
  readonly kwhCapacity: (value: number) => string;
  readonly kw: (value: number) => string;
  readonly pct: (value: number, digits?: number) => string;
  readonly years: (value: number | null) => string;
  readonly monthShort: (month: number) => string;
  readonly hour: (hour: number) => string;
  readonly date: (value: Date) => string;
}

/** The formatters of one locale: the shapes of `components/format.ts`, the locale already bound. */
export const formatters = (locale: Locale): Formatters => ({
  number: (value, digits) => formatNumber(value, digits, locale),
  eur: (value, digits) => formatEur(value, digits, locale),
  eurSigned: (value) => formatEurSigned(value, locale),
  kwh: (value, digits) => formatKwh(value, digits, locale),
  kwhAxis: (value) => formatKwhAxis(value, locale),
  kwhCapacity: (value) => formatKwhCapacity(value, locale),
  kw: (value) => formatKw(value, locale),
  pct: (value, digits) => formatPct(value, digits, locale),
  years: (value) => formatYears(value, locale),
  monthShort: (month) => monthShort(month, locale),
  hour: (hour) => hourLabel(hour, locale),
  date: (value) => formatDate(value, locale),
});

/**
 * One message, with its blanks filled. The lookup is untyped on purpose: the generic `t` below is
 * what pairs a key with the parameters its sentence takes, and it has already checked the pair by
 * the time this runs.
 */
const fill = (locale: Locale, key: MessageKey, params: unknown): string => {
  const message: Messages[MessageKey] = MESSAGES[locale][key];

  if (typeof message === "string") {
    return message;
  }

  return message(params as never);
};

/**
 * One message in one locale: the locale first, then the key. A message that varies in nothing is a
 * string; one that varies takes the parameters its own sentence declares, so a call that forgets a
 * figure, or passes the wrong one, fails to compile rather than printing `undefined` on a page.
 *
 * A component calls the same function through `useI18n()`, where the locale is already bound.
 */
export const t = <K extends MessageKey>(
  locale: Locale,
  key: K,
  ...params: MessageArgs<K>
): string => fill(locale, key, params[0]);

/** What a component reads: the locale, its words and its formatters. */
export interface I18n {
  readonly locale: Locale;
  readonly t: <K extends MessageKey>(key: K, ...params: MessageArgs<K>) => string;
  readonly format: Formatters;
}

/** The three parts a render needs, built once per locale. */
export const createI18n = (locale: Locale): I18n => ({
  locale,
  t: (key, ...params) => fill(locale, key, params[0]),
  format: formatters(locale),
});

/** French, for a call made outside a render: a test, or a plain function building a sentence. */
export const DEFAULT_I18N: I18n = createI18n(DEFAULT_LOCALE);
