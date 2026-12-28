# CLAUDE.md

Claude Code reads this file; **`AGENTS.md` is the authoritative house rules file** and wins on any
conflict. Read it first, then this page for the parts that matter most in day-to-day work.

## What this repository is

PVScale sizes a French residential PV installation: PVGIS 5.3 production hour by hour, a RÉSÉDA /
Enedis / Linky consumption export, the CRE tariff grid, a quote price, and a battery verdict. It is a
Mistral Apps workspace — a Bun workspace and a uv workspace under one NX graph:

| Path | What lives there |
| --- | --- |
| `apps/api` | FastAPI app. The solar domain itself is `apps/api/src/api/solar/` (pure Python, no framework). |
| `apps/web` | TanStack Start front (Router, Query, Vite, Tailwind). Print stylesheet and i18n live here. |
| `apps/agent`, `apps/worker` | Agent and workflow modules. |
| `packages/py/{cli,db,env,utils}` | uv workspace members, imported, not NX projects. |
| `packages/ts/fastapi-tanstack-start` | Owns the generated API client. |
| `tools/` | Scripts outside the graph: `uv.sh`, `install.sh`, `release.sh`, `desktop/`. |
| `docs/` | User guide, technical documentation, screenshots. |

## Commands

```bash
bun run install-all                  # both workspaces + the generated client; after cloning and after any dependency change
bun run dev                          # run the app without the mistral CLI (api 3000, web 3001)
mistral dev                          # the same through the CLI, plus the agent and worker modules
bun run check                        # build, then every project's checks — run before calling a change done
bunx nx run <project>:check          # one project
bash tools/uv.sh run --all-packages pytest apps/api/tests -q
cd apps/web && bun run test
bash tools/uv.sh add --package <member> <dependency>
bash tools/release.sh X.Y.Z --dry-run    # then --push
bash tools/desktop/build.sh [--target windows|linux|macos]   # linux adds an AppImage, macos a .app in a zip
bunx nx run fastapi-tanstack-start:gen-types   # after changing an API model or route
```

Never run a bare `bun install` or `uv sync`: the wrappers set up the package indexes, and `uv sync`
without `--all-packages` leaves the workspace members out. Keep the `packageManager` pin in the root
`package.json`.

## Invariants

- **Every user-visible string is translated.** The UI reads `apps/web/src/i18n/fr.ts` and `en.ts`; a
  string written inline in a component is a bug. The sentences the calculation writes (verdicts,
  warnings, source notes) come from `apps/api/src/api/solar/messages.py` and follow the request's
  `locale`. A third language is a column in each catalogue, nothing else.
- **Release notes are English.** The changelog entry of a version is published verbatim as the release
  notes: write it in English, like `README.md`.
- **One version, one place.** The root `package.json` holds it; `tools/release.sh` is the only thing
  that moves it, closes the CHANGELOG section, commits, tags and pushes. Never tag by hand.
- **The credit line stays.** `Made with <3 by Lasout and AI` appears in the interface, in the PDF
  header, in the README and in the technical documentation. The LICENSE's attribution clause
  requires it; removing it is a licence violation, not a style choice.
- **The domain stays framework-free.** `apps/api/src/api/solar/` imports neither FastAPI nor anything
  web-facing, so it can be tested and reused directly.
- **Numbers in the docs are measured, not remembered.** Recount tests and PDF pages before quoting
  them, and present a dated observation as an observation.

## Known traps

- `bun run check` never runs the Python tests — the `api` project has no `check` target. Run pytest
  explicitly.
- `apps/web` has one pre-existing failing test in `src/root-screens.test.tsx`; it is not yours.
- `apps/api/tests/test_metrics.py` does not collect (a `metric_reader` fixture is missing) — use
  `--ignore=apps/api/tests/test_metrics.py` for a clean run.
- `api.desktop` binds 8722 and walks up to 8723… when it is taken; read the port it prints.
- PVGIS closes for maintenance: the study then falls back to `estimate.py` and says so, with
  `source.degraded = true`. That is not a failure.
- The portable bundle's first paint is French: its pages are prerendered without a reader, then a
  browser-side negotiation switches to the browser's language.
- The Windows executable is cross-built here and never executed here; `--target linux` is the
  end-to-end check.

## Documentation

- `docs/USER-GUIDE.md` — user guide, screen by screen, with screenshots in `docs/img/` (French
  edition: `docs/GUIDE-UTILISATEUR.md`).
- `docs/DEVELOPMENT.md` — architecture, solar domain, API contract, commands, release, PDF export,
  languages, and how to keep the documentation current.
- `apps/web/src/i18n/README.en.md` / `README.md` — adding a language (English, French).
- `CHANGELOG.md`, `LICENSE`.
- If the `docstral` MCP server is available, search it before using an unfamiliar Mistral package or
  `mistral` CLI command.

Made with <3 by Lasout and AI
