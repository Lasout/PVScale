import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";

import { DEFAULT_I18N, createI18n } from "@/i18n";
import type { I18n } from "@/i18n";
import type { Locale } from "@/i18n/locale";

/**
 * The locale a page renders in, its words and its formatters. Only `routes/__root.tsx` provides it,
 * from the locale the router resolved before it rendered anything: no component reads a cookie, so
 * the server's markup and the browser's first render can never disagree about the language.
 */
const I18nContext = createContext<I18n>(DEFAULT_I18N);

export const I18nProvider = ({
  locale,
  children,
}: {
  readonly locale: Locale;
  readonly children: ReactNode;
}) => {
  // One value per locale, so a re-render that changes nothing keeps the same object for the
  // components below and for the formatters they hold.
  const value = useMemo(() => createI18n(locale), [locale]);

  return <I18nContext value={value}>{children}</I18nContext>;
};

/**
 * The words, the formatters and the locale of the page around the caller. A component rendered
 * outside a provider — a chart in a unit test, a screen a hand-built router mounts — reads French,
 * which is the app's default and the language the tests of the charts assert.
 */
export const useI18n = (): I18n => useContext(I18nContext);
