import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";

import { DEFAULT_LOCALE, cookieValue, localeCookie, resolveLocale } from "@/i18n/locale";
import type { Locale } from "@/i18n/locale";

/** What a request says about the reader's language: the chosen one, and the browser's own. */
interface RequestLanguage {
  readonly cookie: string | undefined;
  readonly acceptLanguage: string | undefined;
}

/**
 * The language a request asks for, read where the request is: the document's headers on the server,
 * the cookie in the browser. `createIsomorphicFn` keeps the server half out of the client bundle,
 * which is what lets both halves share this one call.
 */
const requestLanguage = createIsomorphicFn()
  .server(
    (): RequestLanguage => ({
      cookie: getRequestHeader("cookie"),
      acceptLanguage: getRequestHeader("accept-language"),
    })
  )
  .client(
    (): RequestLanguage => ({
      // The cookie the server wrote, or the one the switch wrote: never anything else.
      cookie: typeof document === "undefined" ? undefined : document.cookie,
      // A page served as a file — the portable build's prerendered pages — carries no
      // `Accept-Language` decision, so the browser's own preference stands in for the request's.
      acceptLanguage:
        typeof navigator === "undefined"
          ? undefined
          : (navigator.languages?.[0] ?? navigator.language),
    })
  );

/**
 * Remembers the language the server negotiated. The browser resolves the locale itself on its first
 * render, from this same cookie: writing it here when the reader had none is what makes the two
 * answers agree, and what keeps a reader who came in through an English `Accept-Language` in
 * English on the next request.
 */
const remember = createIsomorphicFn()
  .server((locale: Locale): void => {
    setResponseHeader("Set-Cookie", localeCookie(locale));
  })
  // The browser needs no reminder: the cookie it would write is the one it just read.
  .client((_locale: Locale): void => {});

/**
 * The locale a request speaks: the cookie the reader chose, else the browser's `Accept-Language`,
 * else French. It runs in the root route's `beforeLoad` — on the server for the document, in the
 * browser before the first render and again on each `router.invalidate()` — so a language switch is
 * one navigation and not a reload.
 */
export const resolveRequestLocale = (): Locale => {
  const { cookie, acceptLanguage } = requestLanguage();

  const chosen = cookieValue(cookie);

  if (chosen !== undefined) {
    return resolveLocale(chosen);
  }

  // Nothing chosen yet: the browser's own preference decides, and the answer is written down so the
  // browser reads the same one rather than falling back to the default.
  const negotiated = resolveLocale(acceptLanguage);

  if (negotiated !== DEFAULT_LOCALE || acceptLanguage !== undefined) {
    remember(negotiated);
  }

  return negotiated;
};
