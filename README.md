<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
    <img src="docs/images/logo-light.svg" alt="AuralGrid" width="420">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/alessandrobessi/auralgrid/actions/workflows/ci.yml"><img src="https://github.com/alessandrobessi/auralgrid/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <img src="https://img.shields.io/badge/node-24_LTS-1f8a57" alt="Node 24">
  <img src="https://img.shields.io/badge/SvelteKit-3_%2B_Svelte_5-1f6f8b" alt="SvelteKit 3 and Svelte 5">
  <img src="https://img.shields.io/badge/data-local_SQLite-4f5d55" alt="Local SQLite">
</p>

AuralGrid is a self-hosted ear-training laboratory. It generates listening exercises for
intervals, scales, and chords; records every answer in a local database; and turns that history
into activity grids, statistics, and comparable weekly assessments. No subscription, external
API, or AI service is needed, and your training data never leaves your server.

<p align="center">
  <img src="docs/images/screenshot-dashboard-light.png" alt="The Overview dashboard: today's summary, key numbers, and activity grids for all exercises and for intervals, scales, and chords" width="860">
</p>

## Features

- **Three exercises:** interval, scale, and chord recognition (chords together or as arpeggios)
  with presets or custom answer pools, playback modes, register, tempo, and session length. Audio is synthesized in the
  browser; every question can be replayed exactly as it was asked.
- **Every answer counts:** answers are saved immediately, sessions resume after a reload or a
  restart, and refreshing or double-clicking never creates a duplicate answer.
- **Activity grids:** a GitHub-style grid for all exercises and one per category, in your own
  timezone, with streaks, active days, and practice time.
- **Statistics:** trends with gaps (never fake zeros), per-structure accuracy with uncertainty
  ranges, response times, replays, and a confusion matrix that knows which answers were offered.
- **Adaptive practice:** sessions that ask the answers you find harder, or have practised less,
  more often, and a daily recommendation (for example "Minor seventh vs Dominant seventh") with
  the evidence behind it. Deterministic and explainable: no machine learning, no external AI.
- **Progress and mastery:** transparent skill states (Exploring, Developing, Proficient, Mastered)
  with the evidence behind each, and optional internal grades. Nothing is ever locked.
- **Weekly assessments:** fixed, versioned tests (one play per question, results only at the
  end) give a comparable measure of progress, separate from practice.
- **Checked, not assumed:** an in-app audio check measures clipping, clicks, and overlap of the
  real synth; every page passes automated WCAG 2.1 AA checks in both themes; and statistics stay
  under 500 ms with 100 000 answers ([`docs/PERFORMANCE.md`](docs/PERFORMANCE.md)).
- **Your data stays yours:** history with replay of past questions, CSV and versioned JSON
  export, light and dark themes, keyboard shortcuts, and a phone-friendly layout.

| Training                                                                                                                                                                          | Statistics                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| <img src="docs/images/screenshot-training.png" alt="A chord question after answering: the chosen answer and the correct answer are highlighted, with an explanation" width="420"> | <img src="docs/images/screenshot-statistics.png" alt="Statistics with filters, summary numbers, and trend charts" width="420"> |

<p align="center">
  <img src="docs/images/screenshot-progress.png" alt="The Progress page: internal grades with requirement checklists, and skill states with their evidence" width="760">
</p>

| Confusion matrix (dark theme)                                                                                                                                         | Phone                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| <img src="docs/images/screenshot-confusion.png" alt="Confusion matrix of chord answers in the dark theme: minor and dominant seventh are often confused" width="420"> | <img src="docs/images/screenshot-mobile.png" alt="The dashboard on a phone in the dark theme" width="220"> |

Screenshots show synthetic demo data generated by `npm run screenshots`.

> **Status: milestones M01–M10 implemented; M11 nearly complete (manual listening outstanding).** Practice, adaptive practice and recommendations,
> progress and mastery, history, settings, the dashboard, statistics, weekly assessments, and data
> export work today. Audio quality, accessibility, performance (M11), and the v1.0 release (M12)
> follow. See [`docs/PROGRESS.md`](docs/PROGRESS.md) for the
> current state and [`docs/ROADMAP.md`](docs/ROADMAP.md) for the full specification and plan.

## Stack

| Concern       | Choice                                                               |
| ------------- | -------------------------------------------------------------------- |
| Application   | SvelteKit 3 + Svelte 5 (runes), TypeScript in strict mode            |
| Styling       | Tailwind CSS 4 with CSS custom-property theme tokens (`src/app.css`) |
| Runtime       | Node.js 24 LTS, `@sveltejs/adapter-node` (long-running Node server)  |
| Persistence   | SQLite (better-sqlite3) + Drizzle ORM, versioned SQL migrations      |
| Audio         | Tone.js 15 over the Web Audio API, browser only (ADR 0004, 0006)     |
| Validation    | Zod at the server boundary                                           |
| Tests         | Vitest (unit, integration), Playwright (4 browser projects)          |
| Quality gates | ESLint, Prettier, `svelte-check`, GitHub Actions CI                  |

Architecture decisions are recorded in [`docs/adr/`](docs/adr/README.md).

## Requirements

- **Node.js 24** (exact version in [`.nvmrc`](.nvmrc)). With [fnm](https://github.com/Schniz/fnm)
  or [nvm](https://github.com/nvm-sh/nvm): `fnm use` / `nvm use`. `npm` refuses to install on
  other Node majors (`engine-strict=true`).
- **npm 11** (bundled with Node 24). Use npm only; `package-lock.json` is committed.
- For browser tests: Playwright browsers (see [Testing](#testing)).

## Getting started

```bash
fnm use            # or: nvm use — selects the Node version from .nvmrc
npm ci             # install exact locked dependencies
npm run dev        # development server on http://localhost:5173
```

Open http://localhost:5173. The database is created and migrated automatically on first start at
`./data/auralgrid.sqlite`, and the Overview shows empty activity grids with a **Start training**
button.

First session:

1. Choose an exercise under **Quick start** (or **Train** for every preset and custom setup).
2. Press **Start session**, then **Play** (the first click unlocks browser audio). Answer with a
   click or the number keys; **Next question** continues.
3. At the end (or after **Finish**), the summary shows your score. Back on **Overview**, today's
   square in the grids counts your answers; select a square for the day's details.

Set your timezone in **Settings**: days in the grids and History follow it.

Optional configuration: copy `.env.example` to `.env` (see [Data location](#data-location)).

### Production build

```bash
npm run build      # outputs a standalone Node server to build/
npm start          # runs build/ on http://127.0.0.1:3000
```

`npm start` binds to loopback (`127.0.0.1`) by default; set `HOST`/`PORT` to override (adapter-node
itself would default to `0.0.0.0`). Containerised deployment is planned for M12.

## Commands

| Command                    | Purpose                                                                          |
| -------------------------- | -------------------------------------------------------------------------------- |
| `npm run dev`              | Start the Vite development server                                                |
| `npm run build`            | Production build (adapter-node) into `build/`                                    |
| `npm start`                | Run the production build (binds to 127.0.0.1 unless `HOST` is set)               |
| `npm run preview`          | Preview the production build with Vite                                           |
| `npm run check`            | Svelte and TypeScript checks (`svelte-check`)                                    |
| `npm run lint`             | ESLint                                                                           |
| `npm run format`           | Format all files with Prettier                                                   |
| `npm run format:check`     | Verify formatting without writing                                                |
| `npm run test:unit`        | Unit tests (Vitest, `tests/unit`)                                                |
| `npm run test:integration` | Database and service tests against temporary SQLite files                        |
| `npm run test:e2e`         | Browser tests (Playwright, `tests/e2e`) against a production build               |
| `npm run test:e2e:install` | Install Playwright browsers and system dependencies                              |
| `npm test`                 | Unit and integration tests                                                       |
| `npm run db:migrate`       | Apply pending migrations to `DATABASE_PATH` (also done at startup)               |
| `npm run db:generate`      | Generate a SQL migration after changing the schema (review it)                   |
| `npm run verify`           | All non-browser checks: types, lint, format, unit + integration, build           |
| `npm run bench`            | Performance benchmark on 100 000 synthetic answers; writes `docs/PERFORMANCE.md` |
| `npm run screenshots`      | Rebuild and regenerate the README screenshots from synthetic demo data           |

## Testing

```bash
npm run verify                       # standard non-destructive checks
npx playwright install chromium firefox webkit   # once per machine (or: npm run test:e2e:install)
npm run test:e2e                     # all browser projects
npm run test:e2e -- --project=chromium           # a single browser
```

`test:e2e` builds the app and starts the production server on `127.0.0.1:4173` with a fresh
temporary database. Locally an already-running server on that port is reused. On Linux,
`npm run test:e2e:install` also installs the browsers' system libraries (may need `sudo`), and
Firefox needs an audio device for the library tests (CI starts a PulseAudio null sink).

The dashboard tests (`tests/e2e/dashboard.e2e.ts`) also start their own server on port 4183 with a
brand-new database, so they can check exact counts and restart the server.

Tests never use the real data directory: integration tests and browser tests use temporary SQLite
files. Training workflow tests use a silent audio engine (ADR 0008); library tests use real audio.

## Data location

All user data lives in one SQLite database at `DATABASE_PATH` (default
`./data/auralgrid.sqlite`); its directory is the **data directory**. SQLite also creates `-wal`
and `-shm` files next to it. The `data/` directory, SQLite/WAL files, and backups are ignored by
Git. Do not copy only the `.sqlite` file of a running server as a backup; documented backup and
restore arrive in M12 (AG-051). `npm start`, `npm run dev`, and `npm run db:migrate` read `.env`
if present.

**Export** (Settings → Export your data, or `GET /api/v1/export?format=csv|json`): the CSV has one
row per answer; the JSON file is a versioned document with every session, question, answer,
setting, and assessment protocol. Exports are read-only. Assessments still in progress are left
out until they end.

## Logs

The server writes one line per event to stdout/stderr, prefixed with `[auralgrid]`. An unexpected
error is logged with its stack and a short **reference** (8 hex characters); the browser only
shows the reference, so a problem seen in the UI can be matched to the log entry.

## Security scope

AuralGrid v1 is a **single-user application for a local machine or trusted private network**. It
has no authentication. **Do not expose it to the public internet.** See
[ADR 0001](docs/adr/0001-single-user-private-deployment.md). Every mutating request (API calls and
form submissions) must come from the same host as the server; see
[ADR 0009](docs/adr/0009-persistence-hardening-time-and-settings.md).

## Project structure

```text
src/
  app.css            theme tokens and base styles
  app.html           HTML template
  lib/
    core/music/      MIDI utilities, structure catalog, audio pattern builder (pure)
    core/exercises/  exercise contracts, registry, generators, scheduler, presets (pure)
    core/analytics/  statistical definitions (pure)
    contracts/       Zod request schemas and API DTOs
    audio/           audio engine, Tone.js backend (browser only), fake and silent engines
    training/        API client and training state machine (browser)
    server/          database, services, HTTP helpers (server only)
    navigation.ts    primary navigation (pure, unit-tested)
    components/      shared UI and training components
    assets/          bundled assets (favicon)
  routes/            pages (/, /train, /train/[exercise], /sessions/[id], /library, …) and /api/v1
  env.ts             environment variables (validated at startup)
drizzle/             versioned SQL migrations
tests/
  unit/              Vitest unit tests
  integration/       database and service tests (temporary SQLite files)
  e2e/               Playwright browser tests
docs/
  ROADMAP.md         product specification and milestones (source of truth)
  PROGRESS.md        progress log, test results, limitations, next steps
  adr/               architecture decision records
scripts/             start wrapper (loopback default), migration script
.github/workflows/   CI
```

Modules are imported through the `#lib/*` subpath import (SvelteKit 3 replaced `$lib`); see
[ADR 0005](docs/adr/0005-toolchain-and-runtime.md).

## License

Not yet selected. MIT is proposed for the application code, subject to maintainer approval
(roadmap §14.3).
