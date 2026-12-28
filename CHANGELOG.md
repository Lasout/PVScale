# Changelog

Every notable release of PVScale, most recent first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project follows
[semantic versioning](https://semver.org/).

A release is a Git tag `vX.Y.Z` on `master`; the three portable builds are rebuilt from that tag by
`bash tools/desktop/build.sh`, on a runner of each system.

_Français : le journal est publié en anglais depuis la 0.2.3 ; l'historique des versions antérieures a
été traduit tel quel._

## [Unreleased]

### Added

- **The Windows executable can be signed.** The release workflow signs `PVScale.exe` with an
  Authenticode certificate and verifies the signature, as soon as `WINDOWS_SIGNING_PFX` and
  `WINDOWS_SIGNING_PASSWORD` are configured; without them it is skipped and the notes say the file is
  unsigned. Both guides now explain the SmartScreen prompt and what to click.

- **One icon kit, used everywhere.** The `icons/` folder now carries the application's artwork, and
  every surface takes its icon from it: `pvscale.ico` in the Windows executable's resources,
  `pvscale.icns` in the macOS bundle, the 512 px PNG in the AppImage and its desktop entry, and
  `icons/web/` for the favicon, the apple touch icon and the web app manifest — with the `maskable`
  pair added and the browser chrome colour taken from the kit (`#0B1D36`).
- **The Windows executable is built on Windows**, in the release workflow: Bun only writes PE
  resources when it compiles on that system, so this is what puts the icon in Explorer and the
  taskbar. A cross-build from Linux still works and says it kept Bun's own icon.

## [0.2.3] — 2026-12-28

> The macOS build is not in this release: the macOS runner never came free while it waited, so the
> release went out with the other two. `PVScale.app` ships with the next version.

### Added

- **Linux and macOS builds.** `--target linux` produces a real AppImage (desktop entry, icon,
  `AppRun`) next to the self-extracting binary, and `--target macos` a `.app` bundle with its
  `Info.plist` and `.icns` icon, ad-hoc signed and zipped. A release now publishes all three systems
  with their SHA-256, and the workflow builds each one on a runner of its own system, since Linux and
  macOS pack their own CPython.
- **Bilingual documentation.** The README, the user guide and the technical documentation now exist in
  English and in French: `README.md` (English, the repository's front page) and `README.fr.md`,
  `docs/USER-GUIDE.md` and `docs/GUIDE-UTILISATEUR.md`, `docs/DEVELOPMENT.md` and
  `docs/DEVELOPPEMENT.md`. Each pair carries a language switch at the top, and both editions change in
  the same commit.

### Fixed

- **The desktop build compiles with the pinned Bun.** `bun build --compile` embeds the Bun runtime: built
  with the machine's Bun 1.4.0 instead of the 1.4.4 pinned in `packageManager`, the executable weighed
  100 MB and did not match the one the release publishes (125 MB). The script now takes the verified
  copy from the cache and stops if it is missing.
- **The payload archive is written without GNU tar options.** macOS ships bsdtar, which rejects
  `--sort=name`, so the macOS build stopped at the payload. The archive is now written by Python's
  `tarfile`, sorted, with no owner and no timestamp, so both systems produce the same archive.

## [0.2.2] — 2026-12-28

### Added

- **Running without the `mistral` CLI.** `bun run dev` (or `bash tools/dev.sh`) starts the API and the
  web dev server side by side, on ports of your choosing (`--api-port`, `--web-port`) and, only when
  asked, the database migrations (`--migrate`). Ctrl-C stops both, and one stopping stops the other.
  `mistral dev` remains the fuller runner, with the `agent` and `worker` modules.
- **One-click download.** The Releases page publishes `PVScale.exe` and its SHA-256, and the README
  points at it from the top.

### Fixed

- **The release workflow no longer ran to completion.** It installed the Bun dependencies but not the
  Python workspace, while `bun run check` runs targets through `uv run --no-sync`: `v0.2.0` and
  `v0.2.1` stopped on "Failed to spawn", without ever building or publishing the executable.

## [0.2.1] — 2026-12-28

### Fixed

- The portable build opens the application in the browser's language on the first visit: its pages are
  pre-rendered in French, and a single browser-side negotiation aligns the language with the reader's
  when nothing has been chosen yet. An explicit choice is never overridden.

## [0.2.0] — 2026-12-28

### Added

- **PDF export of a study.** A button in the results prints the simulation as a clean, paginated
  document — recommendation, evaluated quote, monthly figures and typical day, battery and tariff
  verdicts — with no screenshot and no library: the browser's compositor does the work, with a print
  stylesheet and a dated header.
- **Bilingual application, French and English.** The whole interface is translated (339 keys per
  language), the language is chosen in the header and remembered between visits; the server and the
  browser's first paint agree on the language, and `<html lang>` follows it. Numbers, months and times
  follow the same language (`2 333` / `2,333`, `janv.` / `Jan`).
- **Translated calculation sentences.** The server writes its verdicts, notes and warnings in the
  request's language (`StudyRequest.locale`), through a single message catalogue
  (`apps/api/src/api/solar/messages.py`).
- **Release management.** `bash tools/release.sh X.Y.Z` closes the changelog section, bumps the
  version, commits and tags; `.github/workflows/release.yml` builds the portable executable on a clean
  runner and publishes the GitHub release with its SHA-256.

### Changed

- The footer shows the published version next to the credit line.

## [0.1.0] — 2026-12-27

First published release: the whole application, from entering the project to evaluating a quote,
usable online or as a portable executable.

### Added

- **Hour-by-hour sizing.** PVGIS 5.3 production (European Commission) crossed with real consumption
  over a full weather year, then 12 power ratings and 5 battery sizes compared.
- **Meter exports read as they are.** RÉSÉDA (half-hourly load curve, daily readings with a preamble),
  Enedis, Linky: units, delimiters, time steps and site timezone detected.
- **Official regulated tariffs.** CRE grid in force on 2026-08-01 (Base, Heures Creuses, Tempo),
  standing charges per kVA, premiums and export price, comparison of the three options.
- **Multi-plane roofs**, each with its tilt, orientation and share of the power.
- **Battery**, with its quantified verdict: energy shifted, cycles, net present value, payback, and the
  option of charging during off-peak hours (Tempo arbitrage).
- **Evaluation of an existing quote**: total price, power and battery entered as they are, to know what
  the quote is worth instead of sizing a theoretical installation.
- **Interactive charts**: crosshair and floating legend on hover, keyboard reading (arrows, Home, End,
  Escape), visual export of the year, the typical day and the profitability curve.
- **Portable desktop application**: `bash tools/desktop/build.sh` produces a single `PVScale.exe`
  (Windows x64) carrying Python, the API and the pages, with nothing to install. `--target linux`
  builds the same package for local verification.
- **Documentation**: [README](README.md), illustrated [user guide](docs/USER-GUIDE.md) and
  [technical documentation](docs/DEVELOPMENT.md).
- **MIT licence** with a fork attribution clause ([LICENSE](LICENSE)).

### Notes

- PVGIS being unavailable is not a failure: the calculation falls back to a local clear-sky model and
  the interface reports it.
- The prices come from a dated grid; a new CRE deliberation requires an update of the repository
  (`apps/api/src/api/solar/tariffs.py`).

[Unreleased]: https://github.com/Lasout/PVScale/compare/v0.2.3...master
[0.2.3]: https://github.com/Lasout/PVScale/releases/tag/v0.2.3
[0.2.2]: https://github.com/Lasout/PVScale/releases/tag/v0.2.2
[0.2.1]: https://github.com/Lasout/PVScale/releases/tag/v0.2.1
[0.2.0]: https://github.com/Lasout/PVScale/releases/tag/v0.2.0
[0.1.0]: https://github.com/Lasout/PVScale/releases/tag/v0.1.0
