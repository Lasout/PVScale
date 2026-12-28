/**
 * The languages the app speaks, and how a request names one.
 *
 * Nothing here touches React or the request: `index.ts` holds the dictionaries, `provider.tsx` the
 * context and `request-locale.ts` the cookie. This module is the one both sides import, so a test
 * or a plain function can resolve a locale without a router.
 */

/** Every language the app ships, French first: the first entry is the default. */
export const LOCALES = ["fr", "en"] as const;

/** A language the app has a dictionary for. */
export type Locale = (typeof LOCALES)[number];

/** The language a reader gets when nothing else names one. */
export const DEFAULT_LOCALE: Locale = "fr";

/** The cookie the language switch writes and both renders read. */
export const LOCALE_COOKIE = "PVSCALE_LOCALE";

/** True for a value that is one of the app's languages, narrowing its type. */
export const isLocale = (value: string): value is Locale =>
  (LOCALES as readonly string[]).includes(value);

/** One entry of an `Accept-Language` header, or of a cookie list. */
interface Ranked {
  readonly tag: string;
  readonly quality: number;
  readonly position: number;
}

/** Splits one `Accept-Language` entry into its tag and its quality, defaulting to 1. */
const rank = (entry: string, position: number): Ranked => {
  const [rawTag, ...parameters] = entry.trim().split(";");
  const tag = (rawTag ?? "").trim().toLowerCase();

  const quality = parameters
    .map((parameter) => parameter.trim().toLowerCase())
    .filter((parameter) => parameter.startsWith("q="))
    .map((parameter) => Number.parseFloat(parameter.slice(2)))
    .find((value) => Number.isFinite(value));

  return { tag, quality: quality ?? 1, position };
};

/**
 * The locale a value names, whatever wrote it: `en` and `fr-FR` as a cookie carries them, and
 * `fr-FR,fr;q=0.9,en;q=0.4` as `Accept-Language` does. Entries rank by their quality, a tag ranks
 * by its own language (`fr-CA` is French) and anything the app does not ship is the default.
 *
 * A cookie's own value is a single tag, so a call with one entry is the common case; the ranking is
 * what makes a request from an English browser with French second read as English.
 */
export const resolveLocale = (value: string | undefined): Locale => {
  if (value === undefined || value.trim() === "") {
    return DEFAULT_LOCALE;
  }

  const ranked = value
    .split(",")
    .map((entry, position) => rank(entry, position))
    // `q=0` means "not acceptable", not "least wanted".
    .filter((entry) => entry.tag !== "" && entry.quality > 0)
    .toSorted(
      (left, right) => right.quality - left.quality || left.position - right.position
    );

  for (const entry of ranked) {
    const language = entry.tag.split("-")[0];

    if (language !== undefined && isLocale(language)) {
      return language;
    }
  }

  return DEFAULT_LOCALE;
};

/**
 * The `Set-Cookie` value that remembers a language: a year, the whole site, and lax so that a link
 * followed from elsewhere still carries it. A year is long enough to be a preference and short
 * enough that an abandoned one disappears on its own.
 */
export const localeCookie = (locale: Locale): string =>
  `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;

/** Reads one cookie's value out of a `Cookie` header or a `document.cookie` string. */
export const cookieValue = (cookieList: string | undefined): string | undefined => {
  if (cookieList === undefined) {
    return undefined;
  }

  for (const entry of cookieList.split(";")) {
    const [name, ...rest] = entry.trim().split("=");

    if (name === LOCALE_COOKIE) {
      return decodeURIComponent(rest.join("=").trim());
    }
  }

  return undefined;
};
