import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { ReactQueryDevtoolsPanel } from "@tanstack/react-query-devtools";
import {
  HeadContent,
  Scripts,
  createRootRouteWithContext,
  useRouteContext,
  useRouter,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { useEffect } from "react";
import type { ReactNode } from "react";

import { DEFAULT_APP_NAME } from "@/app-name";
import { cookieValue, localeCookie, resolveLocale } from "@/i18n/locale";
import { I18nProvider, useI18n } from "@/i18n/provider";
import { useRootTexts } from "@/root-screens";
import { contributedRootScreens } from "@/root-screens-source";
import { APP_VERSION, PROJECT_URL } from "@/version";
import { WEB_APP_MANIFEST_PATH, WEB_APP_THEME } from "@/web-app-manifest";

import appCss from "@/index.css?url";

export interface RouterContext {
  queryClient: QueryClient;
  /** Where `/` sends the user; see `landing.ts`. */
  landingPath: () => string | undefined;
  /** The app's display name; see `app-name.ts`. Absent only in a test's hand-built router. */
  appName?: string;
}

/**
 * The credit every page carries, in the document shell so no route has to repeat it.
 *
 * The whole sentence is the link: the required words hold no repository name of their own, and the
 * text has to stay exactly as written, so the anchor wraps it instead of adding one.
 */
const CreditFooter = () => (
  <footer className="border-t border-white/5 px-4 py-4 text-center text-[11px] leading-relaxed text-slate-500">
    <a
      href={PROJECT_URL}
      target="_blank"
      rel="noreferrer"
      className="rounded transition-colors hover:text-amber-200 focus-visible:ring-2 focus-visible:ring-amber-300/60 focus-visible:outline-none"
    >
      Made with {"<3"} by Lasout and AI
    </a>
    {/* The release, so a screenshot or a support question names the build it came from. */}
    <span className="mx-2 text-slate-600">·</span>
    <span className="tabular-nums">v{APP_VERSION}</span>
  </footer>
);

/**
 * The language every component below reads. It comes from the root route's context, which
 * `beforeLoad` filled from the request before the first render — the same answer the server rendered
 * with, so hydration never swaps one language for another. `router.invalidate()` re-runs that
 * `beforeLoad`, which is how the language switch repaints the page in place.
 */
/**
 * The portable build serves prerendered files: their markup, and the locale the router carries into
 * the first render, were decided at build time with no reader in front of them. A reader who chose a
 * language (there is a cookie) is never overridden; a reader who has not is re-negotiated once
 * against the browser's own preference, which is what makes an English browser start in English.
 */
const NegotiateLocale = (): null => {
  const router = useRouter();
  const { locale } = useI18n();

  useEffect(() => {
    if (cookieValue(document.cookie) !== undefined) {
      return;
    }

    const preferred = resolveLocale(navigator.languages?.[0] ?? navigator.language);

    if (preferred === locale) {
      return;
    }

    document.cookie = localeCookie(preferred);
    void router.invalidate();
  }, [locale, router]);

  return null;
};

const LocaleScope = ({ children }: { children: ReactNode }) => {
  const locale = useRouteContext({
    from: "__root__",
    // Absent when `beforeLoad` threw, or in a hand-built test router: French is then the answer.
    select: (context): string | undefined => context.locale,
  });

  return (
    <I18nProvider locale={resolveLocale(locale)}>
      <NegotiateLocale />
      {children}
    </I18nProvider>
  );
};

/**
 * The HTML document. Layout belongs in a layout route, not here: wrap pages in a pathless
 * `routes/_<name>.tsx` so a page can opt out of it by living outside that directory.
 *
 * It renders in the root screens' language and direction (`root-screens.tsx`), so the server's
 * document already says which language it is in. `suppressHydrationWarning` covers attributes a
 * script sets on `<html>` before React hydrates, such as the theme class. The TanStack devtools
 * (router and query panels) render only under the dev server: `vp build` strips them.
 */
const RootDocument = ({ children }: { children: ReactNode }) => {
  const { lang, dir } = useRootTexts();

  return (
    <html lang={lang} dir={dir} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <LocaleScope>{children}</LocaleScope>
        <CreditFooter />
        {/* The devtools overlay is a development aid, never part of a document: the box around it
            keeps it off a printed page, whatever markup the panels render. */}
        <div className="no-print">
          <TanStackDevtools
            plugins={[
              {
                name: "TanStack Router",
                render: <TanStackRouterDevtoolsPanel />,
              },
              { name: "TanStack Query", render: <ReactQueryDevtoolsPanel /> },
            ]}
          />
        </div>
        <Scripts />
      </body>
    </html>
  );
};

export const Route = createRootRouteWithContext<RouterContext>()({
  // The locale the root screens speak (`root-screens.tsx`). The server resolves it per request and
  // the browser hydrates with that answer, as the router carries `beforeLoad`'s context; in the
  // browser it re-runs on each navigation and `router.invalidate()`, so a language switch shows.
  beforeLoad: () => ({ locale: contributedRootScreens.resolveLocale() }),
  head: ({ match }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: match.context.appName ?? DEFAULT_APP_NAME },
      {
        name: "apple-mobile-web-app-title",
        content: match.context.appName ?? DEFAULT_APP_NAME,
      },
      { name: "theme-color", content: WEB_APP_THEME },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      // The `icons/` kit's web set, copied into `public/`: an `.ico` for the tabs that still want
      // one, the SVG for the rest, and an apple touch icon for a phone's home screen.
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      // The Mistral apps gateway answers 401 to a request without the session cookie, which a
      // manifest fetch leaves out unless asked: the app could then not be installed.
      {
        rel: "manifest",
        href: WEB_APP_MANIFEST_PATH,
        crossOrigin: "use-credentials",
      },
    ],
  }),
  shellComponent: RootDocument,
});
