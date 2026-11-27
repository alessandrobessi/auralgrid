# AuralGrid — Progress log

Source of truth for scope and acceptance criteria: [`ROADMAP.md`](ROADMAP.md).
Architecture decisions: [`adr/`](adr/README.md).

## Status overview

| Milestone                           | Status                                                             |
| ----------------------------------- | ------------------------------------------------------------------ |
| M01 — Project foundation            | Implemented and verified locally; awaiting first commit and CI run |
| M02 — Music domain and audio engine | Not started (next)                                                 |
| M03–M12                             | Not started                                                        |

| Issue  | Title                      | Status                                                                                          |
| ------ | -------------------------- | ----------------------------------------------------------------------------------------------- |
| AG-001 | Bootstrap project          | Complete                                                                                        |
| AG-002 | Establish quality gates    | Implemented; all gates pass locally. First GitHub Actions run not yet observed (nothing pushed) |
| AG-003 | Application shell          | Complete                                                                                        |
| AG-004 | Architecture documentation | Complete                                                                                        |

## 2026-11-27 — M01 / AG-001–AG-004

- **Status:** AG-001, AG-003, and AG-004 complete. AG-002 implemented and passing locally; its CI
  part is unverified until the workflow runs on GitHub. M01 exit gate: met except "CI
  configuration is committed", which waits for the maintainer's approval to commit.

### Environment inspected

- Repository: `main`, no commits, remote `origin` → GitHub. Pre-existing content: `docs/ROADMAP.md`
  (and a Finder `.DS_Store`, now ignored).
- macOS (Darwin 24.6, arm64). Default Node was 22.13.1 (managed with fnm); npm 10.9.2.
- Node 24.22.3 installed with fnm and pinned. npm 11.19.1 is bundled with it.

### Changes

- **AG-001:** Scaffolded with `sv@1.7.1` (`minimal` template, TypeScript, Prettier, ESLint,
  Vitest, Playwright, Tailwind CSS, adapter-node) into an empty directory and copied in without
  touching `docs/`. Renamed the package `auralgrid`, pinned Node in `.nvmrc` (24.22.3) and
  `engines` (`>=24.0.0 <25`, enforced by `engine-strict`), and committed-ready `package-lock.json`.
  Removed the scaffold's example code.
- **AG-002:** Scripts `check`, `lint`, `format`, `format:check`, `test:unit`, `test:e2e`,
  `test:e2e:install`, `test`, `verify`, `start`. Vitest `unit` project over `tests/unit/`;
  Playwright over `tests/e2e/` against the production build in Chromium, Firefox, WebKit, and
  mobile Chromium (Pixel 7). GitHub Actions workflow `.github/workflows/ci.yml` with a `checks`
  job (lint, format check, type check, unit tests, build) and an `e2e` job (Playwright, report
  artifact on failure).
- **AG-003:** Layout with a skip link, a header with the primary navigation (Overview, Train,
  Statistics, History, Library, Settings), `aria-current` (plus non-colour weight cue) on the
  active section, a main landmark, and a footer. Theme tokens in `src/app.css` (light and dark
  via `prefers-color-scheme`, overridable with `data-theme`), base input/select/textarea styles,
  `.btn`/`.btn-primary`/`.btn-secondary`, a visible `:focus-visible` ring, and reduced-motion
  handling. Every section page states plainly that it is not available yet and names the planned
  milestone. No statistics, zero values, or controls that imply working features are shown. An
  error page with 404 handling. Pure `#lib/navigation.ts` module with unit tests.
- **AG-004:** ADRs 0001–0005 (single-user deployment, SQLite, server-side question generation,
  browser-only audio, toolchain/runtime conventions), `README.md`, this progress log,
  `.env.example` (`DATABASE_PATH`, `DEFAULT_TIMEZONE`), and `.gitignore` (build output, env
  files, test artifacts, `/data/`, SQLite/WAL/SHM files, backups).
- `scripts/start.js`: `npm start` binds the adapter-node server to `127.0.0.1` unless `HOST` is set
  (adapter-node defaults to `0.0.0.0`). Roadmap §14.1 and ADR 0001 require loopback by default.

### Tests executed and actual results (2026-11-27, Node 24.22.3, macOS arm64)

| Check                     | Command                                                                                                                             | Result                                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Type check                | `npm run check`                                                                                                                     | Pass: 480 files, 0 errors, 0 warnings                                                                                   |
| Lint                      | `npm run lint`                                                                                                                      | Pass: 0 problems                                                                                                        |
| Format                    | `npm run format:check`                                                                                                              | Pass                                                                                                                    |
| Unit tests                | `npm run test:unit`                                                                                                                 | Pass: 1 file, 6 tests                                                                                                   |
| Production build          | `npm run build`                                                                                                                     | Pass (adapter-node)                                                                                                     |
| Aggregate                 | `npm run verify`                                                                                                                    | Exit code 0                                                                                                             |
| Browser tests             | `npm run test:e2e`                                                                                                                  | Pass: 44 tests (11 × chromium, firefox, webkit, mobile-chromium)                                                        |
| Dev server smoke test     | `npm run dev` + HTTP requests                                                                                                       | 200 for all six routes, 404 for unknown path, no SSR errors in the log                                                  |
| Production server         | `npm start`                                                                                                                         | 200 on `/`; listening on `127.0.0.1` only (verified with `lsof`)                                                        |
| Clean-checkout simulation | Copied only Git-trackable files to a fresh directory; `fnm use`, `npm ci`, `npm run verify`, `npm run dev`, `CI=1 npm run test:e2e` | All pass (44/44 browser tests, CI mode). Only ignored build/test output created; no `data/` directory or database files |
| Workflow syntax           | YAML parse (`yaml valid`)                                                                                                           | Valid YAML. `actionlint` not installed; semantic validation pending the first GitHub run                                |
| Visual review             | Screenshots: light, dark, 360 px mobile                                                                                             | Reviewed manually; no overflow, readable contrast                                                                       |

Browser tests cover: each page renders with HTTP 200, the correct `<h1>`/title, and the status
notice, with no console or page errors; server-rendered HTML contains the content; the navigation
visits all sections with exactly one `aria-current`; keyboard flow (skip link → main, Tab order
through the brand and the navigation, Enter to navigate, visible focus ring); no horizontal overflow
at 320 px for every page; a 404 page with a working link home.

Theme contrast (WCAG 2.x, computed): text ≥ 13:1, muted text ≥ 6.1:1, accent/danger text ≥ 5.1:1,
accent button text ≥ 5.8:1, and control borders ≥ 3:1 in both themes.

### Decisions or deviations

- **Node 24 LTS instead of the newest LTS (26).** Rationale in ADR 0005. Revisit before v1.0.
- **`#lib` instead of `$lib`.** SvelteKit 3 removed `$lib`. The roadmap's `$lib/...` paths map to
  `#lib/...`. TypeScript module imports use the `.js` extension (ADR 0005).
- **No `svelte.config.js`.** SvelteKit 3 is configured through the `sveltekit()` Vite plugin.
- **adapter-node from M01** instead of M12, so that `build`/`start` produce the real deployment
  artefact. Docker and deployment hardening remain in M12.
- **Pages for all six navigation sections**, not only home/train/statistics, so that navigation
  has no dead links. Each page states its status and planned milestone.
- **`test:integration` and `db:migrate` are not defined yet.** They arrive with the database in
  M03 instead of as empty placeholders. Documented in README.
- **Test locations:** `tests/unit` and `tests/e2e` (roadmap §2.3) instead of the scaffold's
  colocated tests.
- **WebKit keyboard test on macOS uses Option+Tab**, because WebKit on macOS does not focus links
  with Tab by default (verified: plain Tab fails in Playwright WebKit). CI on Linux uses plain Tab.
- **npm 11 install-script policy:** `fsevents` install script explicitly denied in
  `package.json#allowScripts`. It ships a prebuilt binary. Future native dependencies (e.g. a
  SQLite driver) must be approved there deliberately.
- **`docs/ROADMAP.md` is excluded from Prettier.** A first `npm run format` reformatted it (table
  padding only). It was restored from the maintainer's original copy
  (`~/Downloads/AuralGrid-Roadmap.md`). Reformatting that copy reproduced the formatted file
  exactly, which confirms it is the same document. The only intentional edits since then are the
  M01 checkboxes.

### Known limitations

- The GitHub Actions workflow has not run: nothing has been committed or pushed. The Linux
  behaviour of the WebKit keyboard test, in particular, is unverified until it does.
- Only Playwright engines on macOS were tested. Real Safari, mobile Safari, and physical mobile
  devices were not tested (not required until audio milestones).
- The theme can follow the system preference only. The user-facing theme setting is AG-023 (M05).
- No accessibility scanner (e.g. axe) is used yet. Automated accessibility checks are planned for
  AG-047 (M11); M01 relies on the targeted keyboard, landmark, and contrast checks above.

### Unresolved questions

- License: MIT proposed; awaiting maintainer approval (roadmap §14.3, AG-053).
- SQLite driver choice (`better-sqlite3` vs built-in `node:sqlite`): to be decided and recorded in
  AG-011.

### Next issue

- Maintainer: review and approve an initial commit (and optionally a push) so that CI can run and
  the M01 exit gate "CI configuration is committed" is met.
- Then **M02 / AG-005 — MIDI utilities.**
