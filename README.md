# AuralGrid

**Train your ear. Measure your progress.**

AuralGrid is a self-hosted ear-training laboratory. It generates listening exercises for
intervals, scales, and chords; records every answer in a local database; and turns that history
into activity grids, statistics, and practice recommendations. No subscription, external API, or
AI service is needed.

> **Status: early development (milestone M02 — music domain and audio engine).** The music
> theory catalog, pattern builder, and browser audio engine exist, and the Library page can play
> every interval, scale, and chord. **No exercises are available yet** and no training data is
> stored. See [`docs/PROGRESS.md`](docs/PROGRESS.md) for the current state and
> [`docs/ROADMAP.md`](docs/ROADMAP.md) for the full specification and plan.

## Stack

| Concern       | Choice                                                                 |
| ------------- | ---------------------------------------------------------------------- |
| Application   | SvelteKit 3 + Svelte 5 (runes), TypeScript in strict mode              |
| Styling       | Tailwind CSS 4 with CSS custom-property theme tokens (`src/app.css`)   |
| Runtime       | Node.js 24 LTS, `@sveltejs/adapter-node` (long-running Node server)    |
| Persistence   | SQLite + Drizzle ORM — _planned for M03_                               |
| Audio         | Tone.js 15 over the Web Audio API, browser only (ADR 0004, 0006)       |
| Tests         | Vitest (unit), Playwright (Chromium, Firefox, WebKit, mobile Chromium) |
| Quality gates | ESLint, Prettier, `svelte-check`, GitHub Actions CI                    |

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

Optional configuration: copy `.env.example` to `.env`. No variable is required in M01.

### Production build

```bash
npm run build      # outputs a standalone Node server to build/
npm start          # runs build/ on http://127.0.0.1:3000
```

`npm start` binds to loopback (`127.0.0.1`) by default; set `HOST`/`PORT` to override (adapter-node
itself would default to `0.0.0.0`). Containerised deployment is planned for M12.

## Commands

| Command                    | Purpose                                                            |
| -------------------------- | ------------------------------------------------------------------ |
| `npm run dev`              | Start the Vite development server                                  |
| `npm run build`            | Production build (adapter-node) into `build/`                      |
| `npm start`                | Run the production build (binds to 127.0.0.1 unless `HOST` is set) |
| `npm run preview`          | Preview the production build with Vite                             |
| `npm run check`            | Svelte and TypeScript checks (`svelte-check`)                      |
| `npm run lint`             | ESLint                                                             |
| `npm run format`           | Format all files with Prettier                                     |
| `npm run format:check`     | Verify formatting without writing                                  |
| `npm run test:unit`        | Unit tests (Vitest, `tests/unit`)                                  |
| `npm run test:e2e`         | Browser tests (Playwright, `tests/e2e`) against a production build |
| `npm run test:e2e:install` | Install Playwright browsers and system dependencies                |
| `npm test`                 | Alias for the unit tests                                           |
| `npm run verify`           | All non-browser checks: types, lint, format, unit tests, build     |

`npm run test:integration` and `npm run db:migrate` arrive with the database in M03.

## Testing

```bash
npm run verify                       # standard non-destructive checks
npx playwright install chromium firefox webkit   # once per machine (or: npm run test:e2e:install)
npm run test:e2e                     # all browser projects
npm run test:e2e -- --project=chromium           # a single browser
```

`test:e2e` builds the app and serves it with `vite preview` on `127.0.0.1:4173`. Locally an
already-running server on that port is reused. On Linux, `npm run test:e2e:install` also installs
the browsers' system libraries (may need `sudo`).

Tests never use the real data directory. From M03 onward, database tests use disposable SQLite
files.

## Data location

AuralGrid is designed to keep all user data in one **data directory**. From M03 the SQLite
database lives at `DATABASE_PATH` (default `./data/auralgrid.sqlite`). The `data/` directory,
SQLite/WAL files, and backups are ignored by Git. The current milestone creates no user data.

## Security scope

AuralGrid v1 is a **single-user application for a local machine or trusted private network**. It
has no authentication. **Do not expose it to the public internet.** See
[ADR 0001](docs/adr/0001-single-user-private-deployment.md).

## Project structure

```text
src/
  app.css            theme tokens and base styles
  app.html           HTML template
  lib/
    core/music/      MIDI utilities, structure catalog, audio pattern builder (pure)
    audio/           audio engine, Tone.js backend (browser only), fake backend, preview player
    navigation.ts    primary navigation (pure, unit-tested)
    components/ui/   shared UI components
    assets/          bundled assets (favicon)
  routes/            pages: /, /train, /statistics, /history, /library (listening preview), /settings
tests/
  unit/              Vitest unit tests
  e2e/               Playwright browser tests
docs/
  ROADMAP.md         product specification and milestones (source of truth)
  PROGRESS.md        progress log, test results, limitations, next steps
  adr/               architecture decision records
scripts/             start wrapper (loopback default)
.github/workflows/   CI
```

Modules are imported through the `#lib/*` subpath import (SvelteKit 3 replaced `$lib`); see
[ADR 0005](docs/adr/0005-toolchain-and-runtime.md).

## License

Not yet selected. MIT is proposed for the application code, subject to maintainer approval
(roadmap §14.3).
