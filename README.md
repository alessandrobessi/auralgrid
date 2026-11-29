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
intervals, scales, chords, and chord progressions; records every answer in a local database; and turns that history
into activity grids, statistics, and comparable weekly assessments. No subscription, external
API, or AI service is needed, and your training data never leaves your server.

<p align="center">
  <img src="docs/images/screenshot-dashboard-light.png" alt="The Overview dashboard: today's summary, key numbers, and activity grids for all exercises and for intervals, scales, and chords" width="860">
</p>

## Features

- **Four exercises:** interval, scale, chord (together or as arpeggios), and chord progression
  recognition (Roman numerals, voice-led block chords in any key), with presets or custom answer
  pools, playback modes, register, tempo, and session length. Audio is synthesized in the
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

> **Status: v1.0.0 release candidate (all milestones M01–M12 implemented).** Open before the
> final release: manual listening and walkthrough checks, a screen-reader pass, and the licence
> choice. See [`docs/RELEASE_NOTES_v1.0.0.md`](docs/RELEASE_NOTES_v1.0.0.md),
> [`docs/PROGRESS.md`](docs/PROGRESS.md), and [`docs/ROADMAP.md`](docs/ROADMAP.md).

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
itself would default to `0.0.0.0`). It validates `PORT`, `DATABASE_PATH`, `DEFAULT_TIMEZONE`, and
`ORIGIN` and refuses to start with a clear message if one is invalid. Migrations run at startup;
a failed migration stops the server and never deletes data.

### Docker

```bash
docker compose up -d --build     # http://127.0.0.1:3000
docker compose logs -f           # [auralgrid] log lines
docker compose down              # stop (data stays in the auralgrid-data volume)
```

The image (`Dockerfile`, multi-stage, Node 24 slim) runs as the unprivileged `node` user and
keeps all data in `/data`, a named volume in `compose.yaml`. The port is published on
**127.0.0.1 only**: AuralGrid has no authentication. Set `DEFAULT_TIMEZONE` in the environment
or an `.env` file next to `compose.yaml`. A health check polls the home page.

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
| `npm run db:backup`        | Consistent online backup of `DATABASE_PATH`, checked, with a counts report       |
| `npm run db:restore`       | Restore a backup (server stopped); the current database is moved aside           |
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
Git. `npm start`, `npm run dev`, and the `db:*` scripts read `.env` if present.

### Backup and restore

Never copy only the `.sqlite` file of a running server: recent answers may still be in the
`-wal` file. Use the backup script, which uses SQLite's online backup API and is safe while the
server runs:

```bash
npm run db:backup                         # → data/backups/auralgrid-<UTC time>.sqlite (+ .json report)
npm run db:backup -- /path/to/copy.sqlite # or choose the destination
```

Each backup is checked (`integrity_check`), and its row counts are written to a `.json` file next
to it. Keep copies on another disk.

To restore, **stop the server first**, then:

```bash
npm run db:restore -- data/backups/auralgrid-20261129-044316.sqlite
npm start
```

The restore script refuses while a server answers on `HOST`/`PORT`. It also refuses files that
are not AuralGrid databases or fail the integrity check. The current database is **moved aside**
to `auralgrid.sqlite.pre-restore-<time>`, never deleted. Compare the printed counts with the
backup's `.json` report; the server applies newer migrations when it starts.

With Docker:

```bash
docker compose exec auralgrid node scripts/db-backup.js           # backup into the volume
docker compose cp auralgrid:/data/backups ./backups               # copy backups to the host
docker compose stop auralgrid
docker compose run --rm auralgrid node scripts/db-restore.js /data/backups/<file>.sqlite
docker compose start auralgrid
```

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
has no authentication. **Do not expose it to the public internet.** `npm start` binds to loopback
and warns if `HOST` exposes it on every interface; the Docker setup publishes to `127.0.0.1`
only. To reach it from another device, use a trusted network or a tunnel you control. See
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

## Architecture

- **SvelteKit (Node server)** renders pages and serves a small JSON API (`/api/v1`). Questions are
  generated on the server, with their answer key and audio snapshot stored before the browser
  sees them (ADR 0003).
- **SQLite** holds everything: sessions, questions, answers, settings, and assessment protocols.
  Statistics are computed from the answers themselves, never from stored counters (ADR 0002,
  0007).
- **Pure domain modules** (`src/lib/core`) cover music theory, exercises, time, statistics, adaptive
  scheduling, mastery, and assessments. They have no browser or database imports and are tested
  exhaustively.
- **Audio** is synthesized in the browser with Tone.js, behind a small engine interface (ADR 0004,
  0006). An offline audio check measures the same chain (ADR 0015).

All 17 architecture decisions are in [`docs/adr/`](docs/adr/README.md). The full specification and
plan are in [`docs/ROADMAP.md`](docs/ROADMAP.md); progress, test results, and limitations per
milestone are in [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Known limitations

- **Audience:** single user, no authentication. Keep it off the public internet.
- **Instruments:** one synthesized instrument; a sampled piano is deferred.
- **Estimates:** statistics, skill estimates, mastery states, and grades use AuralGrid's own
  initial rules, not validated psychometric standards.
- **Sound and devices:** audio quality and mobile audio depend on the device. Run the in-app audio
  check and listen. A full screen-reader pass on real devices has not been done yet.
- **Data:** exports are CSV and JSON; importing them is not supported (restore a backup instead).
- **Performance:** statistics stay under 500 ms at 100 000 answers on an Apple M4, with a thin
  margin ([`docs/PERFORMANCE.md`](docs/PERFORMANCE.md)).

## License

Not yet selected. MIT is proposed for the application code, subject to maintainer approval
(roadmap §14.3).
