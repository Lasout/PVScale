import { t } from "@/i18n";
import type { Locale } from "@/i18n";
import { resolveLocale } from "@/i18n/locale";
import { resolveRequestLocale } from "@/i18n/request-locale";
import type { RootScreens, RootTexts } from "@/root-screens";

/**
 * The root screens in the language of the request: the redeploy page, the error page, the not-found
 * page and the starter page all read their words from here, and the document's `lang` follows.
 *
 * `root-screens-source.ts` globs this directory, so this module is what the root route resolves. Its
 * `resolveLocale` runs in the root route's `beforeLoad`, outside React, where the request's cookie
 * and `Accept-Language` header are still readable — which is why the language of a page is decided
 * before anything renders and never during a render.
 */
const rootTexts = (locale: Locale): RootTexts => ({
  lang: locale,
  dir: "ltr",
  missingChunkTitle: t(locale, "root.missingChunkTitle"),
  missingChunk: t(locale, "root.missingChunk"),
  reload: t(locale, "root.reload"),
  errorTitle: t(locale, "root.errorTitle"),
  errorDescription: t(locale, "root.errorDescription"),
  retry: t(locale, "root.retry"),
  errorDetails: t(locale, "root.errorDetails"),
  notFound: t(locale, "root.notFound"),
  notFoundDescription: t(locale, "root.notFoundDescription"),
  home: t(locale, "root.home"),
  starterEyebrow: t(locale, "root.starterEyebrow"),
  // The two paths are elements, so the sentence arrives in fragments around them: that keeps every
  // word in the dictionary while the links keep their own markup.
  starterHint: ({ file, directory }) => (
    <>
      {t(locale, "root.starterHint.edit")}
      {file}
      {t(locale, "root.starterHint.or")}
      {directory}
      {t(locale, "root.starterHint.end")}
    </>
  ),
});

const rootScreens: RootScreens = {
  // The request's own language: the chosen cookie, else `Accept-Language`, else French.
  resolveLocale: () => resolveRequestLocale(),
  // The locale the root route resolved, narrowed back to a language this app speaks.
  texts: (locale) => rootTexts(resolveLocale(locale)),
};

export default rootScreens;
