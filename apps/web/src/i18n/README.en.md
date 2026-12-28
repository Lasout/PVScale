# i18n — the languages of the interface

_Français : [les langues de l'interface](README.md) · English : this page_

The app speaks French and English, French by default. No component reads a cookie and no visible string
lives in a `.tsx`: everything goes through this module.

## What the module holds

| File | Role |
| --- | --- |
| `locale.ts` | `LOCALES`, `DEFAULT_LOCALE`, the `Locale` type, `resolveLocale` (cookie, `Accept-Language`), the cookie's name and its writers. Imports nothing and formats nothing: usable anywhere, including in a test. |
| `fr.ts` | The French dictionary, and the `Messages` type derived from it. It is the source language: `export type Messages = typeof fr`. |
| `en.ts` | The English dictionary, typed `satisfies Messages`: a missing key, an invented key or different parameters do not compile. |
| `index.ts` | `MESSAGES`, `t` / `translate`, the formatters bound to a language (`Formatters`), `createI18n`. Re-exports `locale.ts`. |
| `provider.tsx` | `I18nProvider` and `useI18n()`: the language, its words (`t`) and its formatters (`format`). |
| `request-locale.ts` | Resolution on the request side: the cookie on the server, `document.cookie` in the browser. Writes the cookie when the reader has none, so that the server and the browser's first render answer in the same language. |

The formatters live in `components/format.ts`: each function takes the language as its **last
argument**, with French by default. A call that passes no language therefore keeps exactly the French
output it had before (narrow no-break space, decimal comma, `−`, `janv.`, `13 h`), and it is
`i18n/index.ts` that binds them to a language in `Formatters`.

## How the resolution works

1. `routes/__root.tsx` calls `contributedRootScreens.resolveLocale()` in its `beforeLoad`. That is
   `root-screens/pvscale.tsx`, hence `resolveRequestLocale()`, which reads the request: the
   `PVSCALE_LOCALE` cookie, otherwise the `Accept-Language` header, otherwise French.
2. The answer travels in the router context as the existing `locale` field; the document takes its
   language (`<html lang>`) from `texts(locale)`.
3. `routes/__root.tsx` provides `I18nProvider` from that context, so the server and the browser's
   first render cannot diverge. Nothing is read during rendering.
4. The selector (`components/locale-switch.tsx`) writes the cookie then calls `router.invalidate()`:
   `beforeLoad` replays, and the page re-renders in the other language without a reload.

## Adding a third language

1. **Copy** `fr.ts` to `xx.ts`, and translate everything. Keys are dotted and follow the page
   (`form.location.title`, `results.quote.verdict.pertinente`, `chart.year.noun`). A value is a
   string, or a function of the values the sentence varies; those values arrive **already formatted**
   (`format.kwh(x)`, not `x`): a dictionary never formats a number, it is the formatter that the
   language changes.
2. **Declare the language** in `locale.ts`: add `"xx"` to `LOCALES`. Nothing else to touch there:
   `resolveLocale` then accepts `xx`, `xx-YY` and `xx;q=0.8`. Leave `DEFAULT_LOCALE` at `"fr"`.
3. **Register the dictionary** in `index.ts`: `export const MESSAGES: Record<Locale, Messages>
   = { fr, en, xx };`. The `Record<Locale, …>` typing refuses a forgotten dictionary.
4. **Add its formatters** in `components/format.ts`:
   - `INTL_LOCALE`: the `Intl` locale (digit groups, decimal separator);
   - `formatEur`: where the `€` symbol goes (after the figure in French, before it in English);
   - `formatPct`: the space before `%`, or its absence;
   - `formatYears`: the word "an/ans" and its plural;
   - `formatKw`: `kWc` or `kWp`;
   - `MONTHS`: the month abbreviations;
   - `hourLabel`: the time on a 24 h clock (`13 h`) or a 12 h one (`1 pm`).
5. **Nothing to do for the root screens**: `root-screens/pvscale.tsx` reads the `root.*` keys of the
   dictionary, so the not-found page, the error page and the redeployment page follow.
6. **The units**: `unit.kwc`, `unit.kwh` and `unit.eur` are in the dictionary, since "kWc" becomes
   "kWp" in English. A language that keeps `kWc` copies the French value.

### Checks to run

```bash
cd apps/web && bunx tsc --noEmit -p tsconfig.json   # the dictionaries are compared with each other
cd apps/web && bun run test                         # charts and root screens, in French
cd /home/lasout/DEV/PVScale && bunx nx run web:check # builds, serves, renders every page
```

To see the language obtained on the server side, with the built server running
(`node .output/server/index.mjs`):

```bash
curl -s -H 'Accept-Language: en-GB' http://localhost:3000/ | grep -o 'lang="en"' | head -1
curl -s -H 'Cookie: PVSCALE_LOCALE=en' http://localhost:3000/ | grep -o 'Size your solar installation' | head -1
```

## What is not translated yet

The Python calculation writes a few sentences itself: battery and quote verdicts, PVGIS fallback
notes, warnings when reading a consumption file. The form sends `locale` in
`ConsumptionAnalyseRequest`, `ProductionRequest` and `StudyRequest`, and the domain asks
`apps/api/src/api/solar/messages.py` for a key in that language. Two things still come out in French:

- the two PVGIS series warnings (`pvgis.py`: empty hours in the series, and a requested year that
  PVGIS does not cover — built on the spot, not through `messages.py`);
- the messages of an unreadable consumption file (raised by `ConsumptionError`, shown verbatim by the
  API), which address whoever fixes the file rather than the person reading the page.

Two labels stay in French on the English page by design: the default site's name (`Lyon, Rhône`) and
the address example (`12 rue de la République, Lyon`), which describe a French address database.

Made with <3 by Lasout and AI
