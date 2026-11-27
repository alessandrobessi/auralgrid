# AuralGrid — Progress log

Source of truth for scope and acceptance criteria: [`ROADMAP.md`](ROADMAP.md).
Architecture decisions: [`adr/`](adr/README.md).

## Status overview

| Milestone                           | Status                                                                 |
| ----------------------------------- | ---------------------------------------------------------------------- |
| M01 — Project foundation            | Complete (exit gate met; CI green on GitHub)                           |
| M02 — Music domain and audio engine | Implemented and verified automatically; awaiting manual listening test |
| M03–M12                             | Not started                                                            |

| Issue  | Title                             | Status                                                                 |
| ------ | --------------------------------- | ---------------------------------------------------------------------- |
| AG-001 | Bootstrap project                 | Complete                                                               |
| AG-002 | Establish quality gates           | Complete (CI run 45998214072 passed)                                   |
| AG-003 | Application shell                 | Complete                                                               |
| AG-004 | Architecture documentation        | Complete                                                               |
| AG-005 | MIDI utilities                    | Complete                                                               |
| AG-006 | Music catalogs                    | Complete                                                               |
| AG-007 | Audio pattern builder             | Complete                                                               |
| AG-008 | Browser audio adapter             | Implemented; manual desktop listening test outstanding (see checklist) |
| AG-009 | Library preview/developer harness | Complete                                                               |

## 2026-11-27 — M02 / AG-005–AG-009

- **Status:** AG-005, AG-006, AG-007, and AG-009 complete. AG-008 is implemented and passes all
  automated tests, but its acceptance criterion "audible basic notes and chords in manual desktop
  test" needs a human listener. The M02 exit gate needs the manual audio observations below.

### Changes

- **AG-005** `src/lib/core/music/midi.ts`: MIDI validation, transposition (never clips),
  equal-tempered frequency (A4 = 440 Hz, configurable reference), display names (sharps/flats,
  C4 = 60), default practice root range 48–71, and `eligibleRoots` (whole pattern must fit the
  playable range; negative offsets supported).
- **AG-006** `src/lib/core/music/catalog.ts`: all 13 intervals, 13 scales, and 12 chords from
  roadmap §3 with stable IDs, names, and descriptions; `CATALOG_VERSION` 1.0.0. Aliases are
  resolvable but never separate answers: `A4`/`d5` → `TT`, `ionian` → `major`,
  `aeolian` → `natural-minor`, `m7b5` → `half-dim7`. Melodic minor is labelled as the jazz form.
- **AG-007** `src/lib/core/music/patterns.ts`: `AudioEvent`/`AudioPattern` contracts; sequential
  (one beat apart, 90 % note length) and simultaneous (two-beat sustain) patterns with integer-ms
  timing; tempo 40–240 BPM; interval patterns (descending = `[root, root − distance]`; unison =
  two repeated notes melodically and one pitch harmonically); full-octave scale patterns with the
  upper tonic, `both` without a duplicated turning note; root-position chords; pattern validator;
  `PATTERN_BUILDER_VERSION` 1.0.0.
- **AG-008** `src/lib/audio/`: `AudioEngine` interface and errors (`types.ts`); backend-agnostic
  lifecycle engine (`engine.ts`); Tone.js backend (`tone-backend.ts`); test backend
  (`fake-backend.ts`); client-only loader (`browser.ts`). Design and the Tone.js cancellation
  constraint are in ADR 0006. Added dependency `tone@15.1.22` (MIT, exact pin).
- **AG-009** `/library`: listening preview of the whole catalog, with interval playback
  ascending/descending/harmonic, scales ascending/descending/up-and-down, and chords. It has a
  root selector (C3–B4), volume, a live playback status, Stop, and an error state with Retry,
  through the runes controller `preview-player.svelte.ts`. It makes no server requests, so no
  data can be created. A status notice says the full library comes in M11.
- `tests/unit/architecture.test.ts`: enforces the module boundaries: core imports only core and
  uses no browser globals, only `tone-backend.ts` imports Tone.js, and it is only loaded
  dynamically from `browser.ts`.

### Tests executed and actual results (2026-11-27, Node 24.22.3, macOS arm64)

| Check          | Command                                          | Result                                                                   |
| -------------- | ------------------------------------------------ | ------------------------------------------------------------------------ |
| Aggregate      | `npm run verify`                                 | Exit code 0                                                              |
| Type check     | `npm run check`                                  | 0 errors, 0 warnings                                                     |
| Lint / format  | `npm run lint`, `npm run format:check`           | Pass                                                                     |
| Unit tests     | `npm run test:unit`                              | 7 files, 85 tests passed                                                 |
| Browser tests  | `npm run test:e2e`                               | 61 passed, 3 skipped (static server-bundle check runs once, in Chromium) |
| Mutation check | Removed "cancel previous playback" from `play()` | Overlap test failed as expected; restored                                |

Unit coverage includes: C4 = 60, A4 = 440 Hz, octave doubling for every note, invalid notes and
bounds, descending offsets against the playable minimum; exact catalog arrays against the
roadmap tables, uniqueness of IDs/aliases/pitch sets, offset ranges; patterns for **every**
interval × playback × eligible root, scale × direction × eligible root, and chord × eligible root
(validity, bounds, spacing, upper tonic, no duplicated turning note); determinism; engine
scheduling on the audio clock, completion only after pattern + release tail on the audio clock,
cancellation by stop/superseding play/abort signal, unlock failure and retry, volume clamping, and
disposal; preview-player state transitions, errors, and retry.

Browser tests (real Tone.js, all four projects): the library lists 13/13/12 structures; a major
scale, a minor third, and a minor seventh chord each go Playing → Ready with no error alert,
console error, mutating request, or third-party request (the only extra request is Tone's
in-memory `blob:` AudioWorklet module). A new playback replaces the current one, Stop cancels, and
the selected root is used. Completion is confirmed on the audio clock, so these runs show that the
AudioContext actually started and advanced in each engine. The server build check confirms that
no server module imports `tone` or loads the Tone backend chunk.

### Manual audio checklist (outstanding — requires a listener)

Run `npm run dev`, open `/library`, and record browser/OS, then check:

- [ ] Major scale (ascending), minor third (ascending), and minor seventh chord are audible and correct.
- [ ] Harmonic intervals and four-note chords sound together without distortion or clipping.
- [ ] Starting a new sound while another plays stops the first (no overlap); Stop silences promptly without a click.
- [ ] Volume slider changes loudness predictably; default level is comfortable.
- [ ] Leaving the page while a scale plays stops the sound.
- [ ] Optional: mobile Safari/Chrome unlock on first tap.

### Decisions or deviations

- Cancellation replaces the PolySynth instead of releasing voices, because of verified Tone.js
  behaviour (ADR 0006).
- The engine schedules all events up front on the audio clock. Timers are used only for completion
  detection, which is confirmed against the audio clock.
- `$app/env` (not the deprecated `$app/environment`) provides the client-only `browser` constant.
- Tonal was not added: the typed local catalog and MIDI utilities cover M02 without it.
- Volume is not persisted yet. Settings persistence is AG-023 (M05).
- Library root selection is limited to the default practice range (C3–B4).

### Known limitations

- Audible quality, clicks, clipping, and loudness have not been checked by ear (see checklist).
  The −1 dB limiter bounds output peaks, but the timbre and envelope have not been tuned (AG-045, M11).
- Mobile devices and real Safari not tested. Playwright WebKit and mobile-Chromium emulation only.
- Vite emits the client-only Tone backend as an unreferenced file in `build/server`. It is never
  imported (tested).

### Next issue

- Maintainer: complete the manual audio checklist (or report what you hear) so AG-008 and the M02
  exit gate can be closed.
- Then **M03 / AG-010 — Shared exercise contracts.**

## 2026-11-27 — M01 / AG-001–AG-004

- **Status:** complete. Committed as `756b761` and pushed with the maintainer's approval. The
  first GitHub Actions run ([45998214072](https://github.com/alessandrobessi/auralgrid/actions/runs/45998214072))
  passed both jobs: checks in 28 s, and browser tests in 1 m 30 s with 44/44 passed on Linux,
  including the WebKit keyboard test with plain Tab.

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

- ~~The GitHub Actions workflow has not run.~~ Resolved: the first run passed on Linux,
  including the WebKit keyboard test.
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

- ~~Maintainer: approve an initial commit and push.~~ Done: committed and pushed, CI green.
- Then **M02 / AG-005 — MIDI utilities.** (Done; see the M02 entry above.)
