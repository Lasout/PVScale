import { useRouter } from "@tanstack/react-router";

import type { MessageKey } from "@/i18n";
import { LOCALES, localeCookie } from "@/i18n/locale";
import type { Locale } from "@/i18n/locale";
import { useI18n } from "@/i18n/provider";

/**
 * The name of each language, in that language: a reader looking for their own language reads it in
 * the script they read, not in the one the page happens to be in.
 */
const LABEL_KEY: Record<Locale, MessageKey> = { fr: "locale.fr", en: "locale.en" };

/**
 * The two-entry language control. It writes the locale cookie and asks the router to re-run its
 * `beforeLoad`, which re-resolves the language on both sides: no reload, so the reader keeps their
 * scroll and whatever the form already holds.
 */
export const LocaleSwitch = () => {
  const { locale, t } = useI18n();
  const router = useRouter();

  const choose = (next: Locale): void => {
    if (next === locale) {
      return;
    }

    // The cookie is the whole state: the server reads it on the next request, and the browser reads
    // it here, so both renders of the page agree on the language.
    document.cookie = localeCookie(next);
    void router.invalidate();
  };

  return (
    <div
      role="group"
      aria-label={t("locale.group")}
      className="inline-flex items-center gap-0.5 rounded-xl border border-white/10 bg-white/[0.03] p-0.5"
    >
      {LOCALES.map((entry) => (
        <button
          key={entry}
          type="button"
          lang={entry}
          aria-pressed={entry === locale}
          aria-label={t(LABEL_KEY[entry])}
          onClick={() => {
            choose(entry);
          }}
          className={`rounded-[10px] px-2 py-1 text-[11px] font-medium tracking-wide transition-colors focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none ${
            entry === locale
              ? "bg-amber-300/15 text-amber-100"
              : "text-slate-400 hover:text-slate-100"
          }`}
        >
          {entry.toUpperCase()}
        </button>
      ))}
    </div>
  );
};
