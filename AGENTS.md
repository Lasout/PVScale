# AGENTS.md

This is a Mistral Apps workspace: a Bun workspace and a uv workspace under one NX graph, assembled from capabilities by the `mistral` CLI.

## Commands

- `bun run install-all`: install both workspaces. Run it after cloning and after any dependency or capability change.
- `bun run dev`: run the app locally without the `mistral` CLI — `tools/dev.sh` starts the API and the web dev server side by side, ports given with `--api-port` / `--web-port`, database migrations only with `--migrate`. Use it when the CLI is not installed.
- `mistral dev`: run the app locally through the CLI, which also starts the `agent` and `worker` modules and picks a free port for the API.
- `bun run check`: build, then run every project's checks. Run it before calling a change done. `bunx nx run <project>:check` checks one project.
- `bash tools/uv.sh add --package <member> <dependency>`: add a Python dependency. `bun run lock` refreshes `uv.lock`.
- `mistral deploy`: deploy the pushed commit, so commit and push first. `mistral apps modules` lists the modules it deploys.
- `mistral apps logs <module>`: read a deployed module's logs, `--build` for its latest build. Leave the module out to read the gateway.
- `bash tools/release.sh X.Y.Z --dry-run`, then `--push`: cut a release — close the CHANGELOG section, move the version in the root `package.json`, commit, tag, push. The tag triggers `.github/workflows/release.yml`, which rebuilds the desktop app and publishes the GitHub release.
- `bash tools/desktop/build.sh`: build the portable desktop app, one executable that carries a Python runtime, the API and the prerendered pages. `--target windows` (the default) produces `dist/desktop/PVScale.exe`, cross-compiled anywhere; `--target linux` produces the same bundle for this machine plus an AppImage, which is how it is checked end to end; `--target macos` produces a `PVScale.app` in a zip and only runs on macOS. The last two pack the host's own CPython, so they refuse to run elsewhere. It compiles with the bun version `packageManager` pins, and only that one: the runtime is embedded in the executable, so another bun means another binary.

## Project rules

- Every user-visible string is translated: the UI reads `apps/web/src/i18n/fr.ts` and `en.ts`, and the sentences the calculation writes come from `apps/api/src/api/solar/messages.py`, following the request's `locale`. A string written inline in a component is a bug; a third language is a column in each catalogue.
- The artwork lives in `icons/`: the Windows `.exe`, the macOS `.app`, the AppImage, the favicon and the manifest icons all come from that kit, through `apps/web/src/assets/app-icon-*.png` and `icons/web/`. Do not add a second copy of an icon elsewhere; replace the file in `icons/` and let the builds copy it.
- Release notes are written in English: the changelog entry for a version is what the release publishes, and English is what the repository speaks in public. Translate an entry you write, do not publish French notes.
- One version lives in the root `package.json`. Move it with `tools/release.sh` only — never tag by hand, and never release from a dirty tree.
- Keep the credit line `Made with <3 by Lasout and AI` in the interface, in the PDF header, in `README.md` and in `docs/DEVELOPPEMENT.md`: the LICENSE's attribution clause requires it for any redistribution or fork.
- `apps/api/src/api/solar/` is the domain and imports no framework: no FastAPI, no web types, so it stays directly testable and reusable. `apps/api/src/api/routers/` owns the HTTP shapes.
- After changing an API model or route, regenerate the client with `bunx nx run fastapi-tanstack-start:gen-types` and `bunx nx run fastapi-tanstack-start:gen-types-check` to confirm it is current.
- Numbers in the documentation are measured, not remembered: recount tests and PDF pages before quoting them, and present a dated observation as an observation.
- A change to what the app does updates `README.md`, and a change to what a user sees also updates `docs/GUIDE-UTILISATEUR.md` and its screenshots. `docs/DEVELOPPEMENT.md` ends with a table of what to re-check.
- The documentation is bilingual: `README.md` (English) and `README.fr.md`, `docs/USER-GUIDE.md` and `docs/GUIDE-UTILISATEUR.md`, `docs/DEVELOPMENT.md` and `docs/DEVELOPPEMENT.md`. English is the repository's front page; the two editions of a document change in the same commit, and the screenshots stay French in both.

## Where the docs are

- `README.md` / `README.fr.md`: what the app does, how to run it, releases, sources and limits.
- `docs/USER-GUIDE.md` / `docs/GUIDE-UTILISATEUR.md`: the user guide, screen by screen, with the screenshots in `docs/img/`.
- `docs/DEVELOPMENT.md` / `docs/DEVELOPPEMENT.md`: architecture, solar domain, API contract, commands, tariff grid, languages, PDF export, desktop build, releases, known traps.
- `apps/web/src/i18n/README.md` / `README.en.md`: contributing a language. `CLAUDE.md`: the same rules as this file, for Claude Code.

## Capabilities

Each part of this app comes from a capability. `.agents/skills/` holds the skills of the installed capabilities: read the one that covers what you are changing before you change it, and before reading package sources under `node_modules/` or `.venv/`.

- `mistral apps capability list` shows what the registry offers and `mistral apps capability add <id>` adds one. Add a capability rather than rebuilding what it provides.
- `mistral apps capability update` updates the installed capabilities.

## Documentation

If the `docstral` MCP server is available, use it: it is highly recommended. It serves docs for the Mistral SDKs, packages and the `mistral` CLI, checked against the released versions. Search it (`search_docs`) before using a Mistral package or a `mistral` command you have not used yet, and before reading installed package sources.

## Rules

- `install-all` runs the bun version that `packageManager` in `package.json` pins, and downloads it when another one is on PATH. Keep that pin, and do not install another bun.
- Install with `install-all` and `tools/uv.sh`, not a bare `bun install` or `uv sync`: the wrapper sets up the package indexes, and `uv sync` without `--all-packages` leaves workspace members out.
- `.env` is generated from the installed capabilities and is not committed. A setting that your own code reads is declared in `.env.example`, which says how.

## Known traps

- **The SmartScreen prompt is a signature and reputation question.** No build flag answers it: an Authenticode certificate does (see the release workflow's signing step), reputation follows, and nothing else — padding or renaming the executable only makes it look worse. Do not try to work around it in code.
- `bun run check` does not run the Python tests: the `api` project has no `check` target (only `serve` and `gen-openapi`). Run `bash tools/uv.sh run --all-packages pytest apps/api/tests -q` yourself.
- `apps/web` carries one pre-existing failing test in `src/root-screens.test.tsx` ("a source's own screens replace the plain ones…"). Do not take it for the consequence of your change, and do not fix it in passing.
- `apps/api/tests/test_metrics.py` does not collect — a `metric_reader` fixture is missing. Run pytest with `--ignore=apps/api/tests/test_metrics.py` for a clean signal.
- `api.desktop` binds 8722 and walks up to 8723 and beyond when the port is taken; read the URL it prints rather than assuming.
- PVGIS closes for maintenance and answers a redirect instead of an error: the study falls back to `estimate.py` and reports `source.degraded = true`. That is a lower precision, not a failure.
- The portable bundle's first paint is French, because its pages are prerendered without a reader; a browser-side negotiation then switches to the browser's language.
- The Windows executable is cross-built here and never executed here. `--target linux` is the end-to-end check: never report a launcher change as verified when only the Linux bundle ran.
