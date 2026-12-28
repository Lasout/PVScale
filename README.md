# PVScale

Size a solar installation hour by hour, with the figures to back it up.

_Français : [lire en français](README.fr.md) · English : this page_

PVScale answers a simple question, asked one evening over a quote: should I install solar, how much
power, with or without a battery — and is the quote I have been handed any good? The app crosses your
roof, your real consumption, your EDF tariff and the quoted price over a full year of weather, hour
by hour, then compares every power rating and every battery capacity.

![PVScale home page](docs/img/01-accueil.png)

_Screenshots show the French interface; one click on the language switch turns the whole app English._

**[Download PVScale](https://github.com/Lasout/PVScale/releases/latest)** — Windows x64, Linux x86_64
and macOS Apple Silicon: one file per system, nothing to install, each published with its SHA-256.

## What it does

- **Hour-by-hour production** over a whole year, from PVGIS 5.3 (European Commission): SARAH3 in
  Europe, ERA5 elsewhere.
- **Meter exports read as they are**: RÉSÉDA, Enedis, Linky. Delimiter, header, unit (W, kW, Wh, kWh
  per step, cumulative index), time step and site timezone are deduced from the file, and reported
  whenever they were guessed.
- **Official tariff grid of 2026-08-01** (CRE): Base, off-peak (Heures Creuses) and Tempo options,
  standing charges per kVA, export price. Sources and date sit next to every price.
- **Multi-plane roofs**, each with its own tilt, orientation and share of the installed power; the
  productions add up pro rata.
- **Power × battery grid**: 1 to 12 kWp and 0, 2, 4, 6 or 10 kWh of battery compared against
  identical weather, consumption and prices.
- **Quantified battery verdict**: energy shifted, cycles per year, price, net present value and
  payback, with a verdict for each capacity.
- **Evaluation of an existing quote**: the quoted price, power and battery are entered as they are,
  simulated at their own price, then set against the configuration the study recommends.
- **Interactive charts**: crosshair and floating legend on hover, keyboard reading, year view,
  typical day and sizing curve.
- **PDF export** of a study: a clean, paginated document, ready to print or to send to an installer,
  produced by the browser's own compositor, with no library.
- **French and English**: the whole interface is translated, the language is chosen in the header and
  remembered, numbers and dates included; the sentences the calculation writes follow the same
  language.

## How it computes

The steps are those of `apps/api/src/api/solar/study.py`, in this order.

1. **Production.** One PVGIS request per roof plane, in parallel, for 1 kWp: a year of hourly kWh and
   temperatures. If PVGIS does not answer, a local clear-sky model takes over and the calculation
   declares itself "local estimate", never PVGIS.
2. **Consumption.** A meter export, an annual total or a standard profile is mapped onto the *same*
   weather year as the production, so that an hour always pairs a consumption, a production and a
   price.
3. **Hourly price.** The CRE grid gives a price per hour (peak, off-peak, the day's Tempo colour) and
   a standing charge per kVA.
4. **Hour-by-hour dispatch.** Solar covers consumption first, the surplus charges the battery then
   goes to the grid; whatever is missing comes out of the battery, then off the grid.
5. **Savings, net value, payback.** The avoided bill, minus maintenance, discounted at 4 % over 25
   years, gives the net present value; the outlay divided by the yearly savings gives the payback.
6. **Verdicts.** The configuration retained depends on the chosen objective (coverage, value,
   payback); the battery and the quote each receive a verdict and a sentence explaining it.

## Getting started

```bash
bun run install-all   # installs both workspaces (uv + bun) and regenerates the API client
bun run dev           # runs the app
bun run check         # build, then every project's checks
```

The interface answers on <http://localhost:3001>, the API on <http://localhost:3000> (its routes under
`/api`). `bun run install-all` must be run again after cloning and after any dependency change.

`bun run dev` needs only Bun and Python: it starts the API and the web dev server side by side, and
stops on Ctrl-C.

```bash
bash tools/dev.sh --api-port 4000 --web-port 4001   # other ports
bash tools/dev.sh --migrate                         # also runs the database migrations
```

If you have the `mistral` CLI, `mistral dev` remains the fuller runner: it also starts the `agent` and
`worker` modules, and gives the API a port no other process holds.

## Portable builds

Three builds, one file each, nothing to install. They come from the
[Releases](https://github.com/Lasout/PVScale/releases) page — built by CI from the tag, on a runner of
the target system, and published with their SHA-256.

| System | File | First launch |
| --- | --- | --- |
| Windows x64 | `PVScale.exe` | Double-click, then **More info → Run anyway**: the binary is not code-signed, so SmartScreen warns once per new version. |
| Linux x86_64 | `PVScale-x86_64.AppImage` | `chmod +x`, then double-click. Without FUSE: `--appimage-extract-and-run`. |
| macOS Apple Silicon | `PVScale-macos-arm64.zip` | Unzip, then **right-click → Open** on `PVScale.app` (ad-hoc signature, not notarised); otherwise `xattr -dr com.apple.quarantine PVScale.app`. |

All three carry a Python 3.12, the API's sources and the prerendered pages. On first launch each
unpacks into the user's cache directory (`%LOCALAPPDATA%\PVScale\<build>`,
`~/.cache/PVScale/<build>`), starts the server on `127.0.0.1:8722` and opens the browser; later
launches start straight from the unpacked directory.

To build them yourself:

```bash
bash tools/desktop/build.sh                  # dist/desktop/PVScale.exe (Windows x64, cross-compiled)
bash tools/desktop/build.sh --target linux   # dist/desktop/linux-x64/PVScale + PVScale-x86_64.AppImage
bash tools/desktop/build.sh --target macos   # dist/desktop/PVScale-macos-<arch>.zip (on macOS)
```

`--target linux` and `--target macos` must run on their own system: they pack the CPython of the
machine that builds them, and no macOS wheel installs from Linux. The Linux target also serves as the
end-to-end check: it exercises the same archive, the same launcher and the same server as the Windows
build, which itself only runs on Windows.

## Documentation

- [User guide](docs/USER-GUIDE.md) — from entering the project to reading the results, screen by
  screen. _Aussi en [français](docs/GUIDE-UTILISATEUR.md)._
- [Technical documentation](docs/DEVELOPMENT.md) — architecture, solar domain, API contract, commands,
  desktop build, releases. _Aussi en [français](docs/DEVELOPPEMENT.md)._
- [Changelog](CHANGELOG.md) — what changed, version by version.
- [Contributing a language](apps/web/src/i18n/README.en.md) — one dictionary per language, and
  nothing else to touch. _Aussi en [français](apps/web/src/i18n/README.md)._
- [AGENTS.md](AGENTS.md) — the house rules, for an agent or a human taking over the repository:
  commands, invariants, traps. `CLAUDE.md` is the same for Claude Code.

## Releases

A release is a number, a changelog paragraph, a commit and a tag:

```bash
bash tools/release.sh 0.2.1 --push
```

The script closes the "Unreleased" section of the changelog, bumps the root `package.json` version,
commits, tags and pushes. The tag triggers `.github/workflows/release.yml`, which rebuilds the three
portable builds on clean runners — one per system, since Linux and macOS pack their own Python — and
publishes the GitHub release with six files: three builds and their SHA-256.

## Sources and limits

**Sources.** Production comes from PVGIS 5.3, European Commission, Joint Research Centre (SARAH3 and
ERA5 databases). Prices are those of the regulated Tarif Bleu, the CRE grid in force on 2026-08-01;
the exact deliberations are cited in `apps/api/src/api/solar/tariffs.py`. Addresses come from the
French Base Adresse Nationale (`api-adresse.data.gouv.fr`) inside France and from OpenStreetMap
(Nominatim) elsewhere.

**Limits, stated plainly.**

- This is an estimate, not an installer's quote: the price of an installation is a model (€/kWp plus a
  fixed part), not an offer.
- The tariff grid is dated: a new CRE deliberation requires an update of the repository, and the app
  displays the date it uses.
- The calculation assumes future consumption close to the past one, average weather and an
  installation without a failure for 25 years; the local shade of a tree or a gable is not in it.

## Licence

MIT, with an attribution clause for forks: reuse is free, commercial use included, provided the fork
names its origin. The clause, verbatim in [LICENSE](LICENSE):

> **Attribution (the addition to MIT).** Any redistribution of the Software, of a modified version of
> it, or of a work built from it — including a fork published on any platform — must state, in a
> place its users can see (a README, an "about" screen, a credits page or the source distribution),
> that it is derived from PVScale, and name its origin:
>
> ```
> PVScale — https://github.com/Lasout/PVScale
> Made with <3 by Lasout and AI
> ```
>
> Keeping the credit line the project ships in its interface satisfies this. Removing it, or
> presenting the work as original, does not.

Made with <3 by Lasout and AI
