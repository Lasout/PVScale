# Technical documentation

_Français : [Documentation technique](DEVELOPPEMENT.md) · English : this page_

For whoever takes over the repository: what is in it, where each decision is taken, and how not to
get it wrong when running it. A Bun (JavaScript) and uv (Python) monorepo under a single NX graph, a
FastAPI API, a TanStack Start front end, and a solar domain in Python that depends on neither of the
two.

## Architecture

Six projects in the NX graph (`bunx nx show projects`):

| Project | Role |
| --- | --- |
| `api` | The FastAPI API (`apps/api`), served under `/api`. |
| `web` | The TanStack Start front end (`apps/web`), served under `/`. |
| `agent` | The agent (`apps/agent`), declared as the `agents` module. |
| `worker` | The workflows (`apps/worker`), declared as the `workflows` module. |
| `db` | The PostgreSQL migrations (`packages/py/db`). |
| `fastapi-tanstack-start` | The integration that owns the generated API client (`packages/ts/fastapi-tanstack-start`). |

The other Python packages — `packages/py/cli`, `packages/py/env`, `packages/py/utils` — are members
of the uv workspace (`[tool.uv.workspace]` in `pyproject.toml`), not NX projects: they have no
`project.json`, and are used through an import or through
`bash tools/uv.sh run --all-packages python -m cli`. The solar domain, for its part, lives in the
API: `apps/api/src/api/solar/`.

**The API routes** are declared in `apps/api/src/api/routers/api/internal/`, one module per family:

- `tariffs.py` → `GET /api/tariffs`, the tariff catalogue that the form reads to draw its lists;
- `location.py` → `GET /api/location/search` and `GET /api/location/reverse`;
- `consumption.py` → `POST /api/consumption/analyse`, the reading of an export before any calculation;
- `studies.py` → `POST /api/studies` (the full study) and `POST /api/studies/preview` (the production
  for 1 kWp, the one the sliders use);
- `health.py` → the `/health` paths, outside versioning and outside the OpenAPI specification.

This package names no URL segment (`segment = ""` in its `__init__.py`): its modules attach directly
to the API prefix, and `internal` does not appear in the paths. It also declares an empty access
rule, which means "served without a caller": the application's form calls its own API, with no
identity to propagate. The tree is mounted by `create_api_router("api.routers")` in `api/main.py`; a
subtree that omitted the access declaration fails at start-up.

Two servers, two uses: `api.main` is the deployed application (tracing, metrics, probes), and
`api.desktop` is that of the portable executable (see "The desktop build").

**What lives outside the NX graph.** `tools/` carries the scripts that are not projects: `uv.sh` (the
only permitted path to `uv`, with the configured indexes), `install.sh`, `gen-types.sh`, `db.sh`,
`release.sh` (see "Versioning a release"), `dev.sh` and `desktop/` (the launcher and the build of the
executable). `.github/workflows/release.yml` publishes a version from a tag. `apps/web/src/i18n/` and
`apps/web/src/components/print-header.tsx` are the two cross-cutting modules of the front end,
described below.

## The solar domain

`apps/api/src/api/solar/` contains all the computation, and knows neither FastAPI nor the web. Each
module has one responsibility, and only one.

**`timeseries.py` — the hourly grid.** A study sits on a calendar year of 8,760 hours (8,784 in leap
years), expressed in the site's *standard* time (UTC+1 in mainland France), never in civil time: the
daylight-saving shift would make two hours share the same slot, or lose one. This module converts
the timestamps of the two sources — PVGIS in UTC, meter exports in local time with or without an
offset — onto that single grid, and provides the monthly breakdowns the charts need.

**`consumption.py` — the meter export, brought back to an hourly year.** Rather than one parser per
supplier, the module sniffs the shape of the file: separator, header, clock column, value column,
unit (W, kW, Wh, kWh per step, cumulative index), time step. The rows are then sorted by calendar key
(month, day, hour) and projected onto the study's weather year, which keeps the seasonality and the
daily rhythm even if the export dates from another year. Whatever it had to guess goes into
`warnings`, which the form displays. It can also build a typical profile (`synthetic_profile`) or a
uniform profile (`flat_profile`) when there is no file.

**`tariffs.py` — the official grid, as data.** Everything is tax-inclusive and dated:
`EFFECTIVE_DATE` (2026-08-01), `NEXT_REVISION`, and the `SOURCES` — the CRE deliberations and the
ODRÉ datasets — displayed next to each price in the interface. The module exposes the three options
(Base, Off-peak hours, Tempo), the standing charges per kVA, the off-peak-hour presets, the export
price, and `hourly_prices()`, which returns one price per hour of the year. The Tempo calendar is
simulated: the 22 red days are the coldest working days of the site's weather year, weekends
excluded, which is a scenario and not the calendar published by RTE — the module says so.

**`pvgis.py` — the European Commission's client.** `seriescalc` returns one year of hourly power for
a given plane. Two details will dictate your changes: the timestamps are in UTC with a minute offset
linked to the satellite sweep (`:0010`, never `:00`), and the host answers with a redirect to a
maintenance page when it is closed, so a missing `Content-Type` is an outage and not an empty year. A
small cache (96 entries) avoids asking for the same series again when the user moves a setting; the
default year is 2021, within the 2005-2023 range covered by SARAH3 and ERA5.

**`estimate.py` — the clear-sky fallback.** When PVGIS does not answer, this module computes an
hourly series itself: solar geometry, monthly clearness index by latitude, isotropic sky, and
temperature derating. It claims ±15% on the annual production, and the interface labels any result
that comes from it as a "local estimate", never as PVGIS. This is what makes the application usable
offline.

**`simulation.py` — dispatch, the bill, the savings.** One hour, in this order: solar covers
consumption, the surplus charges the battery, the rest goes to the grid; whatever is missing is drawn
from the battery, then from the grid. Grid charging exists but remains optional, with a simple and
reproducible rule (the cheapest hour of a day whose most expensive hour costs at least twice as
much). The module also carries the economics — discounted net present value, payback, cost of a kWh,
CO₂ avoided, battery replacement within the horizon — plus the recommendation grid (`recommend`), and
the two one-sentence verdicts, `battery_verdict` and `quote_verdict`.

**`messages.py` — the sentences the computation writes.** Verdicts, source notes, reading warnings:
the domain no longer composes a French sentence on the fly, it asks for a key. The catalogue is a
`message -> language -> template` dictionary (today `fr` and `en`, tested to have exactly the same
keys), and `num()` also formats numbers the way the language does. A PVGIS failure carries a `code`
next to its operator sentence, so that the reader's sentence is never recovered by comparing text. A
key with no translation falls back on French: a missing translation degrades a sentence, never a
study.

**`study.py` — the order of a study.** It is the conductor, and its order matters: production first,
because PVGIS decides the weather year; consumption and prices are then projected onto *that* year,
so that an hour always pairs a load, a production and a price. One PVGIS request per plane, in
parallel, then weighting by the power shares; the grid of power ratings and batteries; the
recommendation; the battery analysis at the power rating that covers annual consumption; the quote if
there is one; the comparison of the three tariff options; the monthly profiles and the typical days
of the charts.

**`models.py` — the contract.** The Pydantic models of the request and of the response. They are not
decorative: the OpenAPI document is the front end's contract, and `gen-types` turns it into the
TypeScript types against which the form and the charts are written. A field renamed here breaks the
front end's type check instead of emptying a chart.

**`geo.py`** completes the set: address search (Base Adresse Nationale, then Nominatim) and reverse
geocoding, with its own cache and its own timeout.

## API contract

The front end does not hand-code its calls: they are generated from the API's OpenAPI.

```bash
bunx nx run fastapi-tanstack-start:gen-types         # regenerates the client
bunx nx run fastapi-tanstack-start:gen-types-check   # fails if it drifted
```

`gen-types` goes through `bash tools/gen-types.sh`: it writes `apps/api/openapi.json` from the routes,
then regenerates `apps/web/src/api/generated/` (types and SDK) with `openapi-ts`. `gen-types-check`
regenerates both in a working copy and fails if they differ from what is on disk; it compares the
working tree, not the Git index, and it rewrites along the way whatever had drifted. The generated
client is committed with the rest: `bun run install-all` regenerates it, and
`fastapi-tanstack-start:check` — hence `bun run check` — verifies that it is up to date.

## Commands

```bash
bun run install-all
bun run dev          # or: mistral dev
bun run check
```

- **`bun run install-all`** → `bash tools/install.sh`. Checks the Bun pinned in `packageManager`,
  downloads and verifies it if needed, then runs `uv sync --all-packages` and `bun install`, and
  finally `bash tools/gen-types.sh`. Run it again after a clone and after any change of dependency or
  capability.
- **`bun run dev`** → `bash tools/dev.sh`: the API and the front end's development server, side by
  side, in the terminal, until Ctrl-C. This is the launcher that asks nothing of the `mistral` CLI and
  does not rely on it: Bun and Python are enough. Options `--api-port`, `--web-port` and `--migrate`
  (see just below).
- **`mistral dev`** launches the modules declared in `mistral.json`: the web on port 3001, the API on
  port 3000 (the routes under `/api`), plus the `agent` and `worker` modules. Take it when you touch
  those two, or when you want the CLI to pick a free port itself.
- **`bun run check`** → `nx run-many --target=build`, then `nx run-many --target=check`. Concretely:
  the build of the pages, the route smoke test (`bun scripts/smoke.ts`, that is `web:check`), the
  type check and the agent and worker tests, and `gen-types-check` for the client. This is the command
  to run before saying that a change is done.

The tests, project by project:

```bash
bash tools/uv.sh run --all-packages pytest apps/api/tests -q   # the API and its domain
cd apps/web && bun run test                                    # the components, in jsdom
bunx nx run web:check                                          # the build, then every route rendered
```

The first runs the API's Python suite — the solar domain and the routes — with the uv workspace's
environment. The second runs the front end's Bun tests (`bun test --preload ./src/test/setup.js`):
components, chart sliders, root screens. The third starts the built server and renders each route
without parameters to catch what neither jsdom nor the bundler sees: a module that throws on load, a
server render that fails.

> Observed state: `bash tools/uv.sh run --all-packages pytest apps/api/tests -q` passes **74 tests**
> and leaves 3 collection errors in `apps/api/tests/test_metrics.py` (fixture `metric_reader` not
> found in this environment; `--ignore=apps/api/tests/test_metrics.py` sets them aside and then gives
> 68 passing tests). On the front end, `bun run test` passes **59 tests** and leaves one pre-existing
> failure, described in "Known traps".

### The launcher without the CLI

```bash
bash tools/dev.sh                                  # API :3000, web :3001
bash tools/dev.sh --api-port 4000 --web-port 4001  # other ports
bash tools/dev.sh --migrate                        # also runs `python -m cli pre-start`
```

The script starts `bash tools/uv.sh run --no-sync python -m api.dev` (the API, which reloads on every
change), then waits for `/api/health/live` to answer before starting `bun run dev` in `apps/web`. It
exports `BACKEND_PORT` for the front end — the variable read by
`apps/web/vite-plugins/fastapi-tanstack-start.ts` to send `/api` to the API — and `PORT` for the API,
exactly as `mistral dev` does. Each server runs in its own process group (`setsid` where it exists):
Ctrl-C stops both of them, and stopping one stops the other, so that neither survives the terminal
that launched it.

Two deliberate differences from `mistral dev`:

- the `agent` and `worker` modules are not started: they serve the deployed application, and nothing
  the browser calls goes through them;
- the `python -m cli pre-start` step (migrations) is optional, behind `--migrate`. A first run must
  not require a PostgreSQL to display a form that does not read it.

The script refuses to start if `.venv` or `apps/web/node_modules` are missing (`bun run install-all`
first), and if either port is already taken: the API does not drift to a port that the front end's
proxy does not know about.

## Updating the tariff grid

Everything is in `apps/api/src/api/solar/tariffs.py`, and nowhere else:

- `EFFECTIVE_DATE` (and `EFFECTIVE_FROM`), the effective date displayed in the header;
- `NEXT_REVISION`, which turns `is_current()` to `False` and lets the interface say "grid to be
  updated" rather than present out-of-date prices as current;
- `SOURCES`, the list of deliberations cited, displayed on the "Method & sources" page;
- the three `Option`s (`BASE`, `HPHC`, `TEMPO`): energy prices, standing charge per kVA, power ratings
  offered;
- if need be `INJECTION_EUR_PER_KWH`, `INJECTION_SURCHARGE_EUR_PER_YEAR`, `PRIME_AUTOCONSO_EUR_PER_KWC`
  and `CAPEX_HINT`.

Two tests pin the grid and will fall with it, which is their job:
`test_the_tariff_grid_refuses_what_does_not_exist` (a Base 12 kVA standing charge comes to
286.86 €/year, and Base stops at 15 kVA) and
`test_a_custom_heures_creuses_window_must_have_eight_hours`, both in
`apps/api/tests/test_solar_domain.py`. `test_the_tariff_route_serves_the_grid_in_force`, in
`test_solar_routes.py`, verifies that `GET /api/tariffs` serves exactly `tariffs.catalog()`. Update
the grid, then those values, then `CHANGELOG.md`.

## Languages

The interface speaks French and English. French is the default language; English is a complete
translation, not a fallback.

**Where the words live.** `apps/web/src/i18n/`:

| File | Role |
| --- | --- |
| `locale.ts` | `LOCALES`, `DEFAULT_LOCALE` (`fr`), `resolveLocale()`, the cookie's name and value. Imports nothing. |
| `fr.ts` | The French dictionary; its type (`Messages`) is the shape every other language must have. |
| `en.ts` | The English dictionary, `satisfies Messages`: a missing or extra key breaks `tsc`. |
| `index.ts` | `t(locale, key, params)`, `formatters(locale)` (numbers, euros, kWh, percentages, years, months, hours, dates), `createI18n()`. |
| `provider.tsx` | `I18nProvider` and `useI18n()`; the default context is French, for a render outside the application. |
| `request-locale.ts` | Server/browser resolution, and writing the cookie when the reader has none. |
| `i18n.test.ts` | Key parity, resolution, and the French shape frozen to the character. |
| `README.md` | How to add a language, for a contributor. |

**How the language is chosen.** `routes/__root.tsx` calls `resolveRequestLocale()` in its
`beforeLoad`: on the server, the `PVSCALE_LOCALE` cookie then the `Accept-Language` header; in the
browser, the same cookie then `navigator.languages`. The answer travels in the router context (the
`locale` field), so the server and the browser's first paint agree. The
`components/locale-switch.tsx` selector writes the cookie and calls `router.invalidate()`: no reload,
the form stays filled in. `<html lang>` follows.

**The server's sentences.** The domain does not compose French on the fly: it asks
`apps/api/src/api/solar/messages.py` for a key, with the request's language (`StudyRequest.locale`,
`ProductionRequest.locale`, `ConsumptionAnalyseRequest.locale`). A PVGIS failure carries a `code`
(`maintenance`, `unreachable`, `throttled`, …) and the catalogue translates it; an unknown code falls
back on the original sentence. The error messages of an unreadable file stay in French: they are
addressed to the person fixing the file.

**Adding a third language.** Copy `fr.ts`, translate it, add the language to `LOCALES` in `locale.ts`,
give it its formatters in `formatters()`, add its column in `messages.py` for the server's sentences,
and run `bunx tsc --noEmit -p apps/web/tsconfig.json`, `bun run test` and
`bash tools/uv.sh run --all-packages pytest apps/api/tests -q`. `i18n/README.md` details the same
thing on the interface side.

**The portable package's trap.** Its pages are pre-rendered at build time, therefore in French, with
no reader in front of them. A single browser-side negotiation (`NegotiateLocale` in `__root.tsx`)
aligns the language on the browser's when no cookie exists; an explicit choice is never overridden.
Consequence, accepted: the first paint is in French, then it switches.

## PDF export

There is no PDF library, and that is deliberate: the application prints. `Export to PDF`, in the
results, calls `window.print()`; the browser's compositor produces the file. This works identically
from a deployment and from the portable executable, without embedding anything.

- `apps/web/src/index.css` carries the `@media print` stylesheet: white background, slate text,
  accents at legible contrast, boxes without shadow, `@page { size: A4; margin: 14mm 12mm }`.
- `.pv-card` (set by `Card`) and the `svg`s do not split between two pages; headings stay with their
  content (`break-after: avoid`).
- `.no-print` removes from paper what is not the study: header, hero, form, sidebar, language
  selector, devtools, chart tooltips; `.print-only` adds what exists only on paper
  (`components/print-header.tsx`: name, version, site, study date, credit line).
- A complete study fits in 8 A4 pages; the first one carries the recommendation on its own, which is
  the page one keeps.

To check a change to the paper rendering: build (`PVSCALE_DESKTOP=1 bunx nx run web:build`), serve
(`python -m api.desktop --web apps/web/.output/public`), then print with a driven browser and count
the pages of the resulting file.

## The desktop build

```bash
bash tools/desktop/build.sh                    # dist/desktop/PVScale.exe (Windows x64, cross-compiled)
bash tools/desktop/build.sh --target linux     # dist/desktop/linux-x64/PVScale
                                               # + dist/desktop/PVScale-x86_64.AppImage
bash tools/desktop/build.sh --target macos     # dist/desktop/PVScale-macos-<arch>.zip (on macOS)
bash tools/desktop/build.sh --no-appimage      # Linux: the bare binary, without the AppImage
bash tools/desktop/build.sh --keep             # keeps the staging directory, to inspect it
```

Three targets, and one rule that explains the last two: **each target assembles the CPython of the
machine that builds it**. Windows is the exception, its runtime being python.org's `embeddable` zip,
identical everywhere and therefore cross-compilable. `--target linux` and `--target macos` therefore
refuse to run anywhere other than on their own system, with a message that says why rather than a
wheel-resolution failure. The release workflow runs each of them on a runner of its own system.

The script (`tools/desktop/build.sh`) assembles four things:

1. **The pages**: `PVSCALE_DESKTOP=1 bunx nx run web:build` renders each route once into
   `.output/public`. Without this flag, the build keeps rendering on demand, as the deployed
   application does; with it, a page comes off the disk instead of out of a server render. The
   pre-compressed copies (`.br`, `.gz`) are removed, since the desktop server serves plain files.
2. **The API sources**: `api/__init__.py`, `api/desktop.py`, all of `api/solar/`, and the four route
   modules (`tariffs`, `location`, `consumption`, `studies`) with their `__init__`. `health.py` stays
   outside: it imports the deployment's environment and the tracing. A small `app/pvscale.py` serves
   as entry point, so that the neighbouring package is found without `-m`.
3. **The Python runtime**: the embeddable distribution of CPython 3.12.10 (downloaded once into
   `.cache/desktop/`), plus four wheels installed into `Lib/site-packages` — `fastapi`, `uvicorn`,
   `httpx`, `pydantic` — with `--only-binary :all:`, because a target has no compiler. Nothing from
   the workspace environment is copied: the package cannot grow by a dependency that only the
   deployment uses.
4. **The executable**: `bun build --compile --target=bun-windows-x64` on `launcher.ts`. The Bun
   runtime is compiled in and accounts for most of the file: about 125 MB in total. That is also why
   the script refuses to compile with a Bun other than the one pinned in `packageManager` — it takes
   the verified copy that `tools/install.sh` put in the cache, and stops otherwise. Two different
   Buns give two sizes, hence two binaries for the same tag.

**The `python312._pth` file.** The embeddable distribution is isolated: `python312._pth` is the only
place where it looks for its modules, and `import site` is disabled there as long as the file does
not ask for it. The script therefore writes it explicitly — the standard library zip, `.`,
`Lib\site-packages`, `..\app`, then `import site`. Without that last line, no installed package would
be importable; without `..\app`, `api.desktop` would not be found.

**The payload.** The three folders (`app`, `python`, `web`) go into `payload.tar.gz`, built with
`tar --sort=name --owner=0 --group=0` so as to be reproducible. Its SHA-256 digest, truncated to 12
characters, becomes the `BUILD_ID` — that is, the name of the cache folder: two builds of the same
tree unpack to the same place, a new build unpacks elsewhere. `build-info.ts` is written next to the
launcher with that identifier, the version read from `package.json`, the name and the port.

**The launcher** (`tools/desktop/launcher.ts`) is the program the person double-clicks: it unpacks
the payload into `%LOCALAPPDATA%\PVScale\<build>` — or `~/.cache/PVScale/<build>` elsewhere,
`PVSCALE_HOME` forcing the path — through a `.unpacking` folder renamed at the end, so that an
interruption never leaves a half-filled runtime. Then it launches `python app/pvscale.py --web …
--port 8722 --open` and forwards the signals. The server opens the browser when `/api/tariffs`
answers, on the first free port from 8722.

**Why `api.desktop` is separate from `api.main`.** The deployed one is composed behind a gateway:
`/api` goes to FastAPI, `/` to the web server, and the browser bundle calls its own origin
(`VITE_API_URL` empty). An executable has no gateway: `desktop.py` therefore does its own work — it
mounts the same route modules at the same paths, serves the pages on the same origin, and stays
deliberately bare (no tracing, no metrics, no probes). That is also what keeps the executable small:
four packages are enough.

**Explicit MIME types.** The desktop server declares for itself the types of the extensions it serves
(`.js`, `.css`, `.webmanifest`, `.woff2`…). The reason is concrete: `mimetypes` reads the Windows
registry, where `.js` is registered as plain text often enough for a module script to be refused.
Everything else falls back on the usual deduction. `desktop.py` also serves the manifest when the
build has not left one (a server route impossible to pre-render), and refuses any path that would
climb out of the web folder.

**The Windows executable is cross-compiled.** It is assembled, compiled and inspected from any
machine, but only Windows can run it. That is the reason `--target linux` exists: it exercises the
same archive, the same launcher and the same server, with the same set of four packages, to catch a
broken package before sending it to someone. The tests in `apps/api/tests/test_desktop.py` cover the
server itself (pages, hashed assets, API paths, 404, path traversal, manifest, free port).

**The Linux AppImage.** The compiled binary is already self-contained; the AppImage adds what a file
dropped at random does not have: a desktop entry, a name in the applications menu and an icon.
`make_appimage` assembles an AppDir (`usr/bin/PVScale`, `pvscale.desktop`, `pvscale.png`, `.DirIcon`,
`AppRun` which does `exec "$APPDIR/usr/bin/PVScale" "$@"`) then calls `appimagetool`, downloaded once
into `.cache/desktop/`. Two things to know:

- `appimagetool` is itself an AppImage: it is launched with `--appimage-extract-and-run`, as the
  resulting image can be, because FUSE is missing on minimal systems and in containers. A person
  whose distribution has no FUSE uses the same flag.
- if the download or the build fails, the script says so and **leaves the binary alone**, which is a
  complete build. One AppImage fewer is not one build fewer.

The image is read-only once mounted; the payload therefore unpacks into `~/.cache/PVScale/<build>`,
as for the bare binary.

**The macOS bundle.** macOS does not launch a Mach-O dropped in a folder: it needs a `.app`, with
`Contents/MacOS/PVScale`, a `Contents/Info.plist` (identifier, version, executable,
`LSMinimumSystemVersion` 11.0) and `Contents/Resources/AppIcon.icns`. The icon is made with `sips`
and `iconutil` from the two PNGs the web application already embeds (`apps/web/src/assets/`). The
bundle is then signed **ad hoc** (`codesign --sign -`): an arm64 binary must carry at least that much
to start, and Gatekeeper inspects the bundle, not the bare file. It is not a Developer ID signature,
so on first launch of a downloaded copy one needs a right-click → Open, or
`xattr -dr com.apple.quarantine PVScale.app`. The `.app` is distributed inside a zip, because a
download must preserve the executable bit and the shape of the folder.

`--target macos` builds for the machine's architecture (`arm64` on Apple Silicon, `x64` on Intel) and
names the file accordingly: `PVScale-macos-arm64.zip`.

**The artwork lives in `icons/`.** One kit, six folders, and every surface takes its icon from there:
`icons/desktop/pvscale.ico` for the Windows executable and `pvscale.icns` for the macOS bundle,
`icons/png/pvscale-512.png` for the AppImage and its desktop entry, `icons/web/` for the favicon, the
apple touch icon and the manifest. `icons/ios/` and `icons/android/` are unused — this app is not a
mobile build — and stay in the repository as the kit shipped it. The web side has two consumers that
need the pixels *inside* the bundle: `apps/web/src/assets/app-icon-*.png` are the kit's `icons/web/`
PNGs, inlined as `data:` URLs in the manifest route, and `build.sh` copies `icons/web/icon-*.png`
into the payload's `web/icons/`.

## Signing the Windows executable

A fresh `PVScale.exe` makes Windows show **"Windows protected your PC"**. That is SmartScreen, and it
is not a defect in the build: the file is unsigned, and SmartScreen warns for any executable it has
never seen before, signed or not, until that executable has built a reputation. Two things change the
outcome, and only those two:

1. **An Authenticode signature** from a certificate authority, which is what tells Windows who
   published the file.
2. **Reputation**, which Microsoft accrues from downloads and clean runs. An OV certificate starts
   with no reputation, so the prompt can survive a while; an EV certificate is granted reputation
   immediately. A self-signed certificate helps nothing — it is untrusted by definition, and Windows
   treats it worse than no signature at all.

The release workflow is ready for the first one: set two repository secrets and the Windows job signs
every build before computing its SHA-256, then verifies the signature with `signtool verify /pa`.

| Secret | Content |
| --- | --- |
| `WINDOWS_SIGNING_PFX` | the certificate and its private key, as a `.pfx`, base64-encoded (`base64 -w0 cert.pfx`) |
| `WINDOWS_SIGNING_PASSWORD` | the `.pfx` password |

Without them the step is skipped, and the release notes keep saying the file is unsigned. Where to get
a certificate:

- **free for open-source projects**: [SignPath Foundation](https://signpath.org/) signs projects with
  a public repository and a licence that qualifies (PVScale's MIT does); signing then runs through
  their GitHub Action rather than `signtool`;
- **paid, per year**: an OV or EV code-signing certificate from a commercial CA. Since June 2023 the
  private key must live in a hardware token or a cloud HSM, so a CI build signs through the CA's
  service (DigiCert KeyLocker, Azure Key Vault) instead of a `.pfx` file — the two secrets above then
  become that service's credentials;
- **Azure Trusted Signing**, cheaply, for a US/CA/EU organisation with three years of history.

Nothing else helps. Padding the executable, renaming it, or building it to look different makes the
prompt worse, because those are the shapes malware takes.

`--windows-icon` is the one thing that cannot be cross-built: Bun only writes PE resources when it
compiles *on* Windows, so the release builds the executable on a `windows-latest` runner — that is
what gives the `.exe` its icon in Explorer and the taskbar. A cross-build from Linux still works and
says in one line that it kept Bun's own icon.

## Versioning a release

A version is a number, a changelog paragraph, a commit and a tag; the script does all four at once,
and the tag triggers the publication.

```bash
# 1. Describe what changed, under the section already at the top of the changelog
$EDITOR CHANGELOG.md        # ## [Unreleased]

# 2. Check what the script would do
bash tools/release.sh 0.2.0 --dry-run

# 3. Publish: version, changelog, commit, tag, push both
bash tools/release.sh 0.2.0 --push
```

What `tools/release.sh` does, in order:

1. Refuses a dirty working tree, a version that is not `X.Y.Z`, and a tag that already exists.
2. Closes the changelog's `## [Unreleased]` section into `## [X.Y.Z] — YYYY-MM-DD`, opens a fresh
   one, and updates the comparison links at the bottom of the file.
3. Writes the version into the root `package.json` — the only place where it lives: `vite.config.ts`
   reads it at build time, `tools/desktop/build.sh` writes it into the executable, and the
   application's footer displays it.
4. Commits (`chore(release): vX.Y.Z`) and creates an annotated tag `vX.Y.Z`.
5. With `--push`, pushes the commit and the tag.

The tag takes over, in two stages.

A build matrix, one entry per system (`ubuntu-latest` for Windows and Linux, `macos-latest` for
macOS): each job installs the workspace, verifies the commit (`bun run check`), builds its target
(`bash tools/desktop/build.sh --target …`) and deposits its files as a run artefact, with `sha256sum`
or `shasum` depending on what the machine has. The macOS job is not a formality: it is the only
machine capable of assembling the `.app` and signing it.

Then the `publish` job, triggered only on a tag: it downloads the three artefacts side by side, writes
the release note from the changelog entry, and creates the release with the six files. Nothing is
uploaded from the machine that prepares the version, and what is published always comes from the
tagged commit.

Deploying the online application remains separate: `mistral deploy` deploys the pushed commit, so
commit and push before deploying.

## Licence and attribution

The repository is under MIT, with an attribution clause for forks (see `LICENSE`). What a fork must
keep:

- the `LICENSE` file, with its text and its clause;
- a mention visible to its users — README, "about" screen, credits page or source distribution —
  saying that the work derives from PVScale, with the origin:

  ```text
  PVScale — https://github.com/Lasout/PVScale
  Made with <3 by Lasout and AI
  ```

The credit line the application already displays (`apps/web/src/routes/__root.tsx`) is enough to meet
that obligation. Removing it, or presenting the work as original, does not meet it. The regulated
tariffs (CRE) and the PVGIS data keep their own terms.

## Known traps

- **Port 8722 may be taken.** `api.desktop` then looks for the first free port among the next twenty
  (8723, 8724…) and displays it at start-up: if two copies are running, they do not listen in the
  same place. The real number is written to the console ("PVScale — http://127.0.0.1:8723/").
- **PVGIS under maintenance.** The public host closes for upkeep and answers with a redirect instead
  of an error. The API does not return 503 for all that: the study switches over to `estimate.py`,
  `source.degraded` goes to `true` and the interface reports it. A "local estimate" result is not an
  application failure, only a lower precision.
- **`bun install` alone is not enough.** It installs only one of the two workspaces and does not
  regenerate the API client: go through `bun run install-all`. Likewise, `uv sync` without
  `--all-packages` leaves the workspace members aside; use `tools/uv.sh`.
- **The portable package's first paint is in French.** Its pages are pre-rendered with no reader in
  front of them; a browser-side negotiation then switches over to the browser's language. That is a
  choice, not a bug: a pre-rendered page cannot know who receives it.
- **`tools/release.sh` refuses a dirty tree, and it is right.** The tag must point at a commit that
  contains exactly what is published; commit first, or run `--dry-run` to see the plan.
- **The Bun that compiles decides the binary.** `bun build --compile` embeds the Bun runtime:
  compiling with a Bun 1.4.0 when `packageManager` pins 1.4.4 gives a 100 MB executable instead of
  125, without a single line of code changing. `tools/desktop/build.sh` therefore takes the pinned
  copy from the cache (`~/.cache/mistral/bun/<version>/bin`) and refuses to continue if it is
  missing — `bun run install-all` downloads and verifies it.
- **The Windows executable is never run here.** It is cross-compiled and inspected; `--target linux`
  builds the same package for end-to-end verification. Do not say that a change to the launcher is
  verified if it was only verified on Linux.
- **The macOS build is never launched here.** It is built on a macOS runner, and its `.app` has been
  neither opened nor notarised: the CI proves that the bundle is assembled and ad hoc signed, not that
  it starts on a Mac. Say it that way.
- **One front-end test already fails.** `bun run test` in `apps/web` leaves a pre-existing failure in
  `src/root-screens.test.tsx`: "a source's own screens replace the plain ones, given the words and
  the paths". The rest of the suite passes; do not take it for the consequence of your change, and
  do not fix it along the way.

## Keeping this documentation up to date

Three documents, each in two languages, and each one verifies different things:

| Files | Review when… |
| --- | --- |
| `README.md` · `README.fr.md` | a feature appears or disappears; the executable's size changes; a command is renamed. |
| `docs/USER-GUIDE.md` · `docs/GUIDE-UTILISATEUR.md` | the screen changes (label, form section, result card, button): the screenshots are redone with the desktop package. |
| `docs/DEVELOPMENT.md` · `docs/DEVELOPPEMENT.md` | a module appears in `apps/api/src/api/solar/`, a command changes, the test or page counts move. |

The two editions of one document are changed **in the same commit**: a sentence added on one side and
not on the other makes the documentation wrong in one language. The screenshots in `docs/img/` show
the French interface; the English guide says so rather than maintaining a second series of images.

The rules that bind the three live in `AGENTS.md` (and its counterpart `CLAUDE.md`): mandatory
reading before touching the repository, by an agent as much as by a human.

The figures that age fastest, and that must be recounted rather than copied:
`bash tools/uv.sh run --all-packages pytest apps/api/tests -q` (Python tests), `cd apps/web && bun run
test` (front-end tests), and the number of pages of a PDF export. A dated state is presented as an
observed state, never as a rule.

The screenshots in `docs/img/` are redone from the desktop package: `PVSCALE_DESKTOP=1 bunx nx run
web:build`, then `bash tools/uv.sh run --all-packages python -m api.desktop --web
apps/web/.output/public`, then a driven browser that fills the form, runs a study and photographs
each card.

Made with <3 by Lasout and AI
