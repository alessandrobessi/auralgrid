# AuralGrid — Progress log

Source of truth for scope and acceptance criteria: [`ROADMAP.md`](ROADMAP.md).
Architecture decisions: [`adr/`](adr/README.md).

## Status overview

| Milestone                               | Status                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| M01 — Project foundation                | Complete                                                                              |
| M02 — Music domain and audio engine     | Complete (manual audio check: desktop Chrome, reported by the maintainer)             |
| M03 — Interval vertical slice           | Complete (pushed in `db65ee4`; GitHub CI green)                                       |
| M04 — Scale and chord exercises         | Complete (pushed in `db65ee4`; manual listening checks outstanding)                   |
| M05 — Persistence hardening and history | Complete (pushed in `c0606f4`)                                                        |
| M06 — Activity grids and MVP release    | AG-025–AG-027 complete; AG-028 awaiting the manual audio and MVP check; not committed |
| M07–M12                                 | Not started                                                                           |

| Issue  | Title                               | Status                                                             |
| ------ | ----------------------------------- | ------------------------------------------------------------------ |
| AG-001 | Bootstrap project                   | Complete                                                           |
| AG-002 | Establish quality gates             | Complete                                                           |
| AG-003 | Application shell                   | Complete                                                           |
| AG-004 | Architecture documentation          | Complete                                                           |
| AG-005 | MIDI utilities                      | Complete                                                           |
| AG-006 | Music catalogs                      | Complete                                                           |
| AG-007 | Audio pattern builder               | Complete                                                           |
| AG-008 | Browser audio adapter               | Complete (stall and unlock-timeout hardening added in M03)         |
| AG-009 | Library preview/developer harness   | Complete                                                           |
| AG-010 | Shared exercise contracts           | Complete                                                           |
| AG-011 | Database foundation                 | Complete                                                           |
| AG-012 | Session API                         | Complete                                                           |
| AG-013 | Interval generator and presets      | Complete                                                           |
| AG-014 | Training UI and state machine       | Complete                                                           |
| AG-015 | Session summary                     | Complete                                                           |
| AG-016 | Scale recognition                   | Complete (manual listening of each scale outstanding)              |
| AG-017 | Chord quality recognition           | Complete (manual listening check outstanding)                      |
| AG-018 | Reusable configuration and UI       | Complete                                                           |
| AG-019 | Preset and generation tests         | Complete                                                           |
| AG-020 | Lifecycle and concurrency hardening | Complete                                                           |
| AG-021 | Time and timezone semantics         | Complete                                                           |
| AG-022 | History and session detail          | Complete                                                           |
| AG-023 | Settings persistence                | Complete                                                           |
| AG-024 | Error handling and logging          | Complete                                                           |
| AG-025 | Activity queries                    | Complete                                                           |
| AG-026 | Activity grid component             | Complete                                                           |
| AG-027 | Dashboard summaries                 | Complete                                                           |
| AG-028 | MVP verification                    | Automated parts done; manual audio and MVP walkthrough outstanding |

## 2026-11-29 — Scope revision: chord progression recognition (ADR 0017)

- **Status:** implemented and tested locally; not committed.
- **Why:** the maintainer asked for chord progression ear training, which the roadmap had placed
  in v1.3. It is brought forward as a recorded scope revision (ADR 0017, roadmap §15 annotated).
- M12 was pushed as `3e0dd47`.

### Changes

- **Theory** (`progressions.ts`):
  - Ten diatonic progressions, six major and four minor, named by Roman numerals.
  - A deterministic voice-leading routine: bass root at least a fourth below; three upper voices
    with minimal movement, none leaping more than a fourth; all within range.
- **Exercise** `progression-recognition`:
  - A new `progression` category with block-chord playback; the range is the range of keys.
  - Three presets: major-key, pop, minor-key.
  - The explanation names the key mode.
- **Database:** migration `0004` widens the category CHECK constraints (a table rebuild).
  Migrations now run with foreign keys off and must pass `foreign_key_check` (connection and
  `db:migrate`).
- **UI:**
  - A fifth dashboard grid, and the progression category in History, Statistics, and the Library
    filters.
  - Library entries spell the chords in the chosen key and play the voiced progression.
- **Audio check:** a progression case was added (12 cases).
- **Test fix:** the fresh-server browser tests started the server in every project's worker,
  even when that project skipped them, so two projects could race for port 4183. They now start
  only where the tests run, which may explain the earlier one-off flakes. The "Progress" link
  test now matches the name exactly ("Chord progressions" also contains "Progress").
- **Docs:** ADR 0017; README; CHANGELOG (`1.0.0-rc.2`); release notes; roadmap §15 annotated.

### Tests executed and actual results (2026-11-29, Node 24.22.3)

| Check                                                                                 | Result                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify` (macOS)                                                              | Exit 0: types, lint, format, build OK; **266 unit, 92 integration** tests passed                                                                                                                                                                                                                         |
| New unit tests                                                                        | Every progression spelled per diatonic harmony (in C); voicings in range, bass at least a fourth below, no voice leaps more than a fourth, deterministic; generated questions valid and playable; configuration validation; explanation; snapshot pinned to version 1.0.0 (existing snapshots unchanged) |
| New integration tests                                                                 | Progression practice reaches activity (`byCategory.progression`), statistics and its own confusion matrix, adaptive sessions, and the CSV export; upgrades from every earlier schema through `0004`                                                                                                      |
| Browser tests on macOS (training, dashboard, shell, accessibility; all four projects) | 148 passed, 72 skipped, 0 failed; library progression and audio check (12 of 12) passed in all four browsers                                                                                                                                                                                             |
| Clean install + full CI in `node:24.22.3` (Linux)                                     | `npm ci` + `verify` (266 + 92) + all four browser projects: **227 passed, 81 skipped, 0 failed, 0 flaky**                                                                                                                                                                                                |

### Known limitations

- No progression assessment protocol or grade requirement yet (would need new versions).
- No key context is played before a question. Rotations of the same loop are confusable on
  purpose, and the statistics show it.
- Unchanged: the licence decision and the manual gates are open.

### Next issue

- Maintainer: listen to the progressions in the Library and in a session, then approve
  committing and pushing.

## 2026-11-29 — M12 / AG-050–AG-054

- **Status:**
  - AG-050, AG-051, AG-052, and AG-054 are complete.
  - AG-053's documentation is complete, but its licence step needs the maintainer's approval
    (MIT proposed).
  - **v1.0.0 is a release candidate**, not tagged or published. The manual gates below stay open.
- M11 was pushed as `7781c2f`.

### Changes

- **AG-050 Deployment**
  - `scripts/start.js` validates `PORT`, `DATABASE_PATH`, `DEFAULT_TIMEZONE`, and `ORIGIN` and
    exits with a clear message if any is invalid. It warns when `HOST` exposes the server outside
    a container.
  - Multi-stage `Dockerfile` (Node 24 slim, `npm ci` of the lockfile, dev dependencies pruned):
    non-root `node` user, `/data` volume, health check. `.dockerignore` added.
  - `compose.yaml` publishes on `127.0.0.1:3000` only, with a named volume.
- **AG-051 Backup and restore**
  - `npm run db:backup`: SQLite's online backup API (safe while running), `integrity_check`, and a
    `.json` counts report.
  - `npm run db:restore`: refuses while a server answers, refuses invalid or non-AuralGrid files,
    and moves the current database and its WAL/SHM files to `.pre-restore-<time>` (never
    deleted).
  - Both procedures are documented for Node and Docker (ADR 0016).
- **AG-052 Release regression:** results below. There is a new upgrade test from every earlier
  schema version (1, 2, and 3 migrations) to the latest.
- **AG-053 Documentation**
  - README: Docker, backup and restore, configuration validation, security scope, architecture,
    known limitations, and the new commands.
  - ADR 0016. The licence is not selected (awaiting approval).
- **AG-054 Release candidate:** `CHANGELOG.md` and `docs/RELEASE_NOTES_v1.0.0.md`, with every
  gate and its actual status.

### Tests executed and actual results (2026-11-29, Node 24.22.3)

| Check                                                         | Result                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run verify` (macOS)                                      | Exit 0: types, lint, format, build OK; 253 unit and 91 integration tests passed                                                                                                                                                                        |
| New integration tests                                         | Backup of a live database restored into a fresh environment, with identical sessions and sample attempt records; the existing database is moved aside; restore refuses while a server answers and refuses non-backups; upgrade from every prior schema |
| Clean install + full CI in `node:24.22.3` (Linux, PulseAudio) | `npm ci` + `verify` + all four browser projects: **219 passed, 81 skipped, 0 failed, 0 flaky**                                                                                                                                                         |
| README walkthrough in a clean Linux container                 | `npm ci`, build, start, an adaptive arpeggio session (4 answers), `db:backup`, stop, `db:restore`, restart: **4 answers intact**, previous database kept aside                                                                                         |
| Docker image (456 MB)                                         | A fresh container migrates the database into `/data`; runs as `node`; published on 127.0.0.1 only; answers survive `docker restart` and a **new container** on the same volume; backup inside the container works; health check is `healthy`           |
| Docker restore                                                | Refused while running; one-off container restore with the service stopped; counts match the backup                                                                                                                                                     |
| `docker compose`                                              | Config valid; stack builds, answers, and backs up (tested on a temporary port, because 3000 was in use on this Mac)                                                                                                                                    |
| Browser tests on macOS                                        | **Not run in full**: this Mac's live audio clock is still stalled (see M11). The Linux run covers all browser tests                                                                                                                                    |
| Manual gates                                                  | **Open**: listening checklist, M06 walkthrough, and a screen-reader pass need the maintainer and real devices                                                                                                                                          |

### Known limitations

- The release gates that need a person (listening, walkthrough, screen reader) and the licence
  decision are open. v1.0.0 stays a candidate.
- The Docker image is 456 MB (Debian slim plus Node and native modules). An Alpine image would
  need a musl build of better-sqlite3 and was not pursued.
- Old `.pre-restore-*` copies are not cleaned up automatically, by design.

### Next issue

- Maintainer:
  1. ~~Approve committing and pushing M12~~ (pushed as `3e0dd47`).
  2. Decide on the licence: MIT is proposed; with approval, add `LICENSE` and update the README.
  3. Run the manual gates. After a reboot or restarting `coreaudiod`, the macOS browser tests can
     also be re-run.
- Then, with approval: tag `v1.0.0` (locally, or published).

## 2026-11-29 — M11 / AG-045–AG-049

- **Status:**
  - AG-046 is deferred, as its acceptance allows.
  - AG-047, AG-048, and AG-049 are complete.
  - AG-045's automated measurements pass in every browser, but its acceptance also needs recorded
    manual listening, so it stays open.
  - Exit gate: the performance results and the automated audio and accessibility results are
    recorded. The manual audio and browser matrix is outstanding (requires the maintainer).
- M10 was pushed as `c5adb26`.

### Changes

- **AG-045 Audio quality**
  - `/library/audio-check` renders 11 cases offline through the real chain and measures them:
    peak at full volume, click score, end level, overlap at the next note, chord against single
    loudness, and volume-curve error.
  - The page offers Listen buttons and the manual checklist. `analysis.ts` is unit-tested on
    synthetic signals.
  - **Defects found by measurement and fixed:**
    - Sequential notes overlapped: −10 dB at 100 BPM and −5 dB at 240 BPM. The release went from
      0.35 s to 0.07 s; overlap is now −44 dB and −19.5 dB.
    - The synth level went up 4 dB (8–12 dB of headroom was unused). Chords peak at −4.7 dBFS at
      full volume and stay within 0.1 dB of single notes.
  - The volume curve matches `value²` exactly. The check passes in Chromium, Firefox, WebKit, and
    phone Chromium.
- **AG-046 Sampled piano:** deferred. No sample set has verified redistribution terms; the synth
  remains the only instrument (ADR 0015).
- **AG-047 Accessibility**
  - `@axe-core/playwright` 4.14.0 (dev-only) runs WCAG 2.1 A/AA rules on 9 pages and on a
    training question, its feedback, and its summary, in light and dark, on desktop and phone.
  - Defects found and fixed:
    - Library chord buttons: the accessible name lacked the visible text (2.5.3).
    - A link in running text relied on colour alone; links in text are now underlined (1.4.1).
    - Scrollable tables and grids were not keyboard-reachable; they are now focusable, labelled
      regions (2.1.1).
  - A new test checks that reduced motion turns transitions off.
- **AG-048 Performance**
  - `npm run bench` seeds 100 000 attempts over a year and writes `docs/PERFORMANCE.md`: machine,
    dataset, p50/p95/max of 12 queries, and query plans.
  - **First run (Apple M4):** statistics over 365 days and all time missed the 500 ms target at
    986 ms and 1 059 ms p95.
  - **Fixes, without new indexes (the plans already use them):** one-pass day grouping, options
    parsed once per distinct set, configurations read once per session, and options fetched only
    when a category is selected.
  - **Now:** every activity and statistics query is under 500 ms p95 (worst: 493 ms), with a thin
    margin.
- **AG-049 Library**
  - Category filters and search by name, symbol, or alias, with a live count.
  - Note names from the chosen root; aliases; a tempo setting.
  - Chords play together, as an arpeggio up, or as an arpeggio down. Links to the audio check.
  - The preview notice is removed. Every structure has an explanation and three playback buttons
    (tested); library use never records an attempt (tested).
- Docs: ADR 0015; README (status, "Checked, not assumed", `npm run bench`); roadmap AG-046–AG-049
  ticked.

### Accessibility review (manual, 2026-11-29)

Reviewed in the browser and backed by automated tests:

- **Keyboard:**
  - Skip link, then navigation, then content, in order.
  - Training: Space plays, digits answer, Enter goes on.
  - Activity grid arrows and Home/End; chart sliders with arrow keys.
  - Scrollable tables reachable with Tab.
  - Visible focus rings in both themes.
- **Touch:** every flow runs in the phone project (Pixel 7 profile), with no horizontal page
  scroll and controls at least 40 px high.
- **Text alternatives:**
  - Every chart has a table view.
  - Grid cells have full text labels.
  - Correct and incorrect are shown with words and symbols, not colour alone.
- **Contrast:** axe colour-contrast passes in both themes; theme tokens are documented in
  `app.css`.
- **Motion:** reduced motion disables transitions; the pulse animations use `motion-safe`.
- **Not reviewed:** a full screen-reader pass (VoiceOver or NVDA) on real devices. Recommended
  before v1.0.

### Tests executed and actual results (2026-11-29, Node 24.22.3)

| Check                                                                   | Result                                                                                                                                                               |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify` (macOS)                                                | Exit 0: types 0 errors and 0 warnings, lint clean, format clean, build OK                                                                                            |
| Unit tests                                                              | 253 passed (new: analysis functions on synthetic signals)                                                                                                            |
| Integration tests                                                       | 87 passed                                                                                                                                                            |
| Browser tests (macOS)                                                   | Accessibility (42), dashboard, and audio-check tests pass. **Real-time playback tests fail on this Mac at the moment**: see below                                    |
| Clean install + full CI in `node:24.22.3` (Linux, PulseAudio null sink) | `npm ci` + `verify` (253 + 87) + all four browser projects: 216 passed, 79 skipped, **1 flaky** (WebKit two-tab test failed once, passed on retry; first occurrence) |
| Benchmark (Apple M4, 100 000 attempts)                                  | All activity and statistics queries under 500 ms p95 after the fixes (see `docs/PERFORMANCE.md`)                                                                     |

**macOS audio stall (environment, not code):**

- During this session, the Mac's live audio stopped advancing. On `about:blank`, with no app
  code, a new `AudioContext` reports "running" but its clock advanced 5 ms in 1.5 s in Chromium
  and 0 in WebKit, with the built-in speakers as the default output.
- AuralGrid correctly detects the stall and shows "Audio unavailable".
- The library's real-time playback tests therefore fail locally. They pass on Linux with a
  virtual audio device. The offline audio check is unaffected.
- Restarting the macOS audio service (`sudo killall coreaudiod`) or rebooting should restore
  local playback.

### Known limitations

- The audio check measures objective properties only; manual listening (AG-045) is required.
- The statistics performance margin is thin at 100 000 attempts. A cached daily aggregate is the
  documented next step if real data grows.
- One WebKit two-tab browser test flaked once on Linux under full load. To watch.
- Unchanged: the M06 manual MVP check (AG-028) and the listening checks are outstanding.

### Next issue

- Maintainer: run the manual listening checklist on `/library/audio-check` (and the M06
  walkthrough), then approve committing and pushing M11 (pushed as `7781c2f`).
- Then **M12 — Deployment and v1.0 release candidate.**

## 2026-11-28 — M10 / AG-041–AG-044

- **Status:**
  - All four issues are implemented, with their acceptance criteria covered by automated tests.
  - Exit gate met: mastery evidence can be inspected, every skill can be practised from it, and no
    unimplemented grade is offered as achievable.
- M09 was pushed as `eaa30dc`.

### Changes

- **AG-041 Mastery states** (`mastery-1`)
  - Unassessed, Exploring, Developing, Proficient, and Mastered, per comparable context, evaluated
    from the most advanced state down.
  - Mastered needs at least 40 answers, an estimate of at least 90%, and at least 80% on the
    latest 20. The evidence query is now ordered by time.
  - Each state has a plain reason and the next step.
- **AG-042 Progress page** (`/progress`, linked from Overview and Statistics)
  - Skill cards per context: state badge, estimate ± standard deviation (or "Not enough
    evidence"), evidence, next step, and a Practise button that starts an adaptive session.
- **AG-043 Internal grades** (`grades-1`)
  - Foundations, Recognition, and Fluency, each with progress toward every requirement.
  - Requirements are preset contexts at a state, or the latest weekly result of a protocol.
    `validateGrades` checks they all exist.
  - Later grades are listed as unavailable. The rules are labelled internal, and nothing is
    locked.
- **AG-044 Chord arpeggios**
  - Arpeggio up, arpeggio down, and mixed playback for chords; the realized arrangement is stored.
  - Harmonic output is unchanged (existing snapshots pass); the chord protocol is unchanged.
- **Other**
  - `StartSessionButton` is shared by recommendations and progress.
  - The recommendation card now reads "No weak spot found" when nothing is weak, instead of "Not
    enough evidence".
  - README: features, status, and a Progress screenshot.
  - ADR 0014; roadmap AG-041–AG-044 ticked.

### Tests executed and actual results (2026-11-28, Node 24.22.3)

| Check                                             | Result                                                                                                                                                                            |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify` (macOS)                          | Exit 0: types 0 errors and 0 warnings, lint clean, format clean, build OK                                                                                                         |
| Unit tests                                        | 251 passed (new: boundaries 0, 19, 20, 39, 40; a failing recent 20 withholds Mastered; never Mastered below 40; grade validation and progress; arpeggio patterns up, down, mixed) |
| Integration tests                                 | 87 passed (new: states per context from real records, grade contexts listed without data, latest assessment result for grades, assessments excluded from skill states)            |
| Browser tests (macOS, 2 full runs)                | 169 passed, 39 skipped each run (the 10 fresh-server tests run only in desktop Chromium), including an arpeggio session and the Progress page                                     |
| Clean install + full CI in `node:24.22.3` (Linux) | `npm ci` + `verify` (251 + 87) + all four browser projects: 169 passed, 39 skipped                                                                                                |
| GitHub CI for M09 (`eaa30dc`)                     | Green                                                                                                                                                                             |

### Known limitations

- The thresholds are initial product rules, not validated standards (the UI says so).
- Grades use the latest weekly assessment result, so a weaker week can undo a requirement. This
  is intentional (ADR 0014).
- Unchanged: the M06 manual MVP check (AG-028) and the M04 listening checks are outstanding.
  M10 adds arpeggios to the listening checklist.

### Next issue

- ~~Maintainer: approve committing and pushing M10~~ (pushed as `c5adb26`).
- Then **M11 — Audio quality, accessibility, and performance.**

## 2026-11-28 — M09 / AG-037–AG-040

- **Status:**
  - All four issues are implemented, with their acceptance criteria covered by automated tests.
  - Exit gate met: adaptive selection works on real records and is explained in the UI, with no
    external AI dependency.
- M08 was pushed as `5160f34`.

### Changes

- **AG-037 Skill context and estimation**
  - `src/lib/core/adaptive/skills.ts` defines versioned skill keys. A context is category +
    playback setting + instrument + the exact pool.
  - Estimates are Beta(1,1) posteriors (mean and standard deviation) over a trailing 90-day window
    (model `beta-1-1@1`).
  - `skill-evidence.ts` reads practice and adaptive attempts only; assessments are separate.
  - Estimates are computed from attempts; there is no cache table (ADR 0013).
- **AG-038 Weighted scheduler**
  - `adaptive-1`: balanced blocks while evidence is thin; otherwise 25% uniform picks and 75%
    weighted by `max(0.05, 1 − mean) + 1/√(n+1)`.
  - Never three in a row. The RNG is injected. Each pick is explained (balanced, exploration,
    weakness, or uncertainty).
  - Assessment and practice scheduling are unchanged.
- **AG-039 Recommendations**
  - `recommend-1` looks, in order, for a confusion pair (≥ 5 wrong answers of one kind, ≥ 20% of
    the target's answers, n ≥ 10), then the weakest target (estimate < 80%, n ≥ 10), and otherwise
    recommends exploration (no data, insufficient data, or no weakness).
  - A confusion leads to error-focused practice with just the two answers.
  - The text always includes counts. The recommendation appears on the dashboard and Train.
- **AG-040 Adaptive session integration**
  - `mode: 'adaptive'` goes through the ordinary sessions API; an "Adaptive" checkbox is added to
    the configuration form.
  - The server records scheduler and model versions in the session configuration and refuses
    client-supplied ones.
  - The reason for each pick is stored in `questions.selection_json` (migration `0003`) and
    returned only with the answer result ("Why this question: …").
  - The mode appears in history, the statistics filter, and the training title. Statistics gains
    skill estimates per context.
- Docs: ADR 0013; README features and status; roadmap AG-037–AG-040 ticked; README screenshots
  regenerated (now with the recommendation card).

### Tests executed and actual results (2026-11-28, Node 24.22.3)

| Check                                             | Result                                                                                                                                                                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run verify` (macOS)                          | Exit 0: types 0 errors and 0 warnings, lint clean, format clean, build OK                                                                                                                                                                                    |
| Unit tests                                        | 243 passed (12 new: known posteriors, context separation, weights, eligibility and no triple repeats, balanced fallback, a 40 000-draw distribution test within 0.012 of the expected probabilities, min7/dom7 fixture, thin-data exploration, explanations) |
| Integration tests                                 | 85 passed (5 new: separate pools, assessments excluded, 90-day window, adaptive session through the API with versions and reasons, weak target favoured, forged settings refused, recommendation from real records)                                          |
| Browser tests (macOS, 2 full runs)                | 164 passed, 36 skipped each run (the 9 fresh-server tests run only in desktop Chromium)                                                                                                                                                                      |
| Clean install + full CI in `node:24.22.3` (Linux) | `npm ci` + `verify` (243 + 85) + all four browser projects: 164 passed, 36 skipped                                                                                                                                                                           |
| GitHub CI for M08 (`5160f34`)                     | Green                                                                                                                                                                                                                                                        |

### Known limitations

- Estimates are smoothed success rates, not ability ratings. They ignore guessing (2-option pools
  start near 50%) and forgetting.
- The thresholds and weights are proposed defaults. Change them only together with a new version.
- Unchanged: the M06 manual MVP check (AG-028) and the M04 listening checks are outstanding.

### Next issue

- ~~Maintainer: approve committing and pushing M09~~ (pushed as `eaa30dc`).
- Then **M10 / AG-041 — Mastery states**.

## 2026-11-28 — M08 / AG-033–AG-036, plus restyle and README

- **Status:**
  - All four issues are implemented, with their acceptance criteria covered by automated tests.
  - Exit gate met: assessments run from start to finish with a separate trend, and exports are
    checked against the database records.
  - The UI restyle, logo, and README screenshots were requested by the maintainer alongside M08.
- M07 was pushed as `758b5b0`.

### Changes

- **AG-033 Assessment protocols**
  - `src/lib/core/assessments/protocols.ts` defines the three roadmap protocols: 20, 24, and 32
    items. Each protocol fixes the pool order, playback, tempo, the synth, and a register of
    C3–B3, with a balanced blueprint of target and root.
  - Migration `0002` adds `assessment_protocols` and `sessions.assessment_protocol_id`.
  - Startup inserts missing protocols and refuses to start if a stored protocol differs from the
    code (immutability).
  - Runs ask each blueprint item once, in random order, at its fixed root.
- **AG-034 Assessment UX**
  - Answers return a receipt (no correctness). The session DTO hides the correct count while a
    run is active, restored state shows receipts, and the summary returns 409 until the end.
  - The dashboard, statistics, and exports leave out running assessments.
  - **Playback:** one completed play per question; an interrupted play can be repeated. After a
    reload, a local flag blocks a second listen. The server refuses answers that report replays.
  - **During the run:** the view shows "Answered: n" and "Answer saved".
  - **Results page:** shows the protocol and the chance level.
  - Runs ended early are `incomplete`. Runs can be resumed. Practice behaviour is unchanged.
- **AG-035 Assessment trends**
  - Only completed runs count. Each protocol version has its own trend, and the weekly result is
    the first completed run of each local week; other runs are listed, never preferred.
  - Statistics shows a separate trend chart with a dashed chance line. Train and the dashboard
    show this week's status with Start, Take again, or Resume.
- **AG-036 Data export**
  - `GET /api/v1/export?format=csv|json`:
    - CSV: one row per answer, 27 columns, RFC 4180, UTF-8 BOM, formula-injection protection.
      Optional `from`, `to`, and `category` filters; invalid values return 400.
    - JSON: a versioned document (`schemaVersion: 1`).
  - Both formats are read-only and run in one transaction. Settings has download links and backup
    guidance.
- **Restyle (maintainer request)**
  - **Logo:** grid cells stacked like an equalizer. Used in the header, footer, favicon, and
    README.
  - **Page:** tinted background with soft glows; raised `card` surfaces with depth; a sticky,
    translucent header (from the `sm` breakpoint); pill navigation.
  - **Buttons:** primary buttons with a gradient and shadow, and hover lift (reduced motion is
    respected).
  - **Dashboard:** a "today" banner, and KPI cards with icon chips; day details sit beside the
    grids on wide screens.
  - **Fix found while reviewing:** after answering, every option was disabled at 60% opacity,
    which washed out the correct and wrong highlights. The highlighted options now stay at full
    strength with tinted backgrounds.
- **README**
  - Logo (light and dark), badges, a feature list, and six screenshots.
  - `npm run screenshots` regenerates them from synthetic demo data on a temporary database.
- **Logging fix**
  - A keepalive save cut off by a closing tab used to be logged as "Unexpected API error" (500).
  - It is now a `client_closed` 400 logged at info level, with a unit test.
- **Test fixes:**
  - The migration upgrade test no longer depends on state left by an earlier test, and it now
    checks migration `0002`.
  - `createScenario` gained per-answer timing, replays, and configuration overrides.
- Docs: ADR 0012; README; roadmap AG-033–AG-036 ticked.

### Tests executed and actual results (2026-11-28, Node 24.22.3)

| Check                                             | Result                                                                                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify` (macOS)                          | Exit 0: types 0 errors and 0 warnings, lint clean, format clean, build OK                                                                 |
| Unit tests                                        | 231 passed (new: protocols, blueprint, weekly rule, CSV, client assessment state, cancelled requests)                                     |
| Integration tests                                 | 80 passed (new: assessment lifecycle and non-disclosure, trends, immutability, export fixtures, read-only export, upgrade through `0002`) |
| Browser tests (macOS)                             | 163 passed, 33 skipped (the 8 fresh-server tests run only in desktop Chromium), including a full assessment (E2E-10) and exports (E2E-12) |
| Clean install + full CI in `node:24.22.3` (Linux) | `npm ci` + `verify` (231 + 80) + all four browser projects: 163 passed, 33 skipped                                                        |
| Found by tests                                    | The training view showed the score right after an assessment's last answer, before the results page (fixed)                               |
| Visual review                                     | Dashboard, Train, statistics, training, confusion matrix, light and dark, 1280 px and 390 px (README screenshots)                         |
| GitHub CI for M07 (`758b5b0`)                     | Green                                                                                                                                     |

### Known limitations

- The one-play rule is enforced in the browser, plus a server check on reported replays. It
  exists for comparability, not security (ADR 0012).
- The weekly result uses the week in which a run ended.
- JSON import is not provided (not required for v1.0). Backup and restore come in M12.
- Unchanged: the M06 manual MVP check (AG-028) and the M04 listening checks are outstanding.

### Next issue

- ~~Maintainer: approve committing and pushing M08 and the restyle~~ (pushed as `5160f34`); run the M06 manual check.
- Then **M09 / AG-037 — Skill context and estimation.**

## 2026-11-28 — M07 / AG-029–AG-032

- **Status:**
  - All four issues are implemented, with their acceptance criteria covered by automated tests.
  - Exit gate met: statistics match hand-calculated fixtures, and every chart and table follows
    the same filters.
- M06 was pushed as `35cbae8`. The M06 manual MVP check (AG-028) is still outstanding.

### Changes

- **AG-029 Analytics service**
  - `src/lib/core/analytics/statistics.ts` is pure. It computes pooled accuracy, the median
    response time with its sample count, replays per answer, and no-replay accuracy. Every ratio
    carries its numerator and denominator, and is null when the denominator is zero.
  - It also provides the Wilson interval and per-target skill statistics.
  - `src/lib/server/services/statistics.ts` provides the filters, all from the URL:
    - **Period:** 7, 30, 90, or 365 days, or all time, in local days of the profile timezone.
    - **Category, mode, configuration and playback:** configuration is the versioned preset, or
      "custom".
  - The filter menus list only values present in the data. All reads run in one transaction.
- **AG-030 Trend charts**
  - `TimeChart.svelte` draws dependency-free SVG charts:
    - answers per day or week;
    - accuracy, with a 7-day rolling line for daily ranges;
    - median response time, with sample counts in the tooltip and table.
  - Gaps mean no data. Long ranges use Monday weeks.
  - Hover, tap, and keyboard tooltips; the chart is a `slider`, so screen readers announce each
    value. Every chart has a table view.
- **AG-031 Confusion matrix**
  - One category at a time; row percentages or counts; row totals.
  - Answers never offered show as a dot, unlike a genuine 0. Empty rows show no percentages.
  - A warning appears when several answer-option sets are mixed.
- **AG-032 Skill breakdown**
  - Per structure: answers, accuracy with correct count, a 95% Wilson range, median time (n), and
    replays per answer.
  - Sorting: weakest, strongest, or most practised. "Low data" structures (fewer than 10 answers)
    are listed last.
  - Category drill-down from the category table.
- **Bugs found during review and fixed:**
  - Charts kept a 640 px width inside grid items, so the page scrolled sideways on phones. Fixed
    with `min-w-0` and a `viewBox`.
  - Isolated values in long line charts were invisible.
  - Weekly axis labels overlapped.
  - The browser test showed that each chart's accessible name contained "period" and collided with
    the Period filter. The wording was changed.
- Tests: the integration seeding helper moved to `createScenario` in `tests/integration/helpers.ts`.
- Docs: ADR 0011; README status; roadmap AG-029–AG-032 ticked.

### Tests executed and actual results (2026-11-28, Node 24.22.3)

| Check                                             | Result                                                                                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify` (macOS)                          | Exit 0: types 0 errors and 0 warnings, lint clean, format clean, build OK                                                               |
| Unit tests                                        | 20 files, 214 passed (12 new: hand-calculated summary, Wilson, series, rolling window, weeks, skills, sorting, matrix)                  |
| Integration tests                                 | 6 files, 68 passed (5 new: local date bounds, every filter with exact metrics, URL parsing, matrix vs an independent SQL count, skills) |
| Browser tests (macOS, 2 full runs)                | 161 passed, 27 skipped each run (the 6 fresh-server tests run only in desktop Chromium)                                                 |
| Clean install + full CI in `node:24.22.3` (Linux) | `npm ci` + `verify` (214 + 68) + all four browser projects: 161 passed, 27 skipped                                                      |
| Mutation checks                                   | Ignoring the configuration filter → 1 integration test fails; UTC instead of local date bounds → 2 fail; both restored                  |
| Visual review                                     | Statistics with about 3,200 seeded attempts: 30, 90, and 365 days, chord matrix, light and dark, 1280 px and 390 px                     |
| GitHub CI for M06 (`35cbae8`)                     | Green                                                                                                                                   |

### Known limitations

- Instrument, protocol, and structure filters are not offered yet. There is one instrument and no
  assessments, so they could not change any result (ADR 0011).
- The Wilson interval is approximate: answers from one person are not independent. The page says so.
- Without a configuration filter, the confusion matrix mixes answer-option sets. A warning is shown.

### Next issue

- ~~Maintainer: approve committing and pushing M07~~ (pushed as `758b5b0`); run the M06 manual MVP check.
- Then **M08 / AG-033 — Assessment protocols.**

## 2026-11-28 — M06 / AG-025–AG-028

- **Status:**
  - AG-025, AG-026, and AG-027 are complete, with their acceptance criteria covered by automated
    tests.
  - AG-028 is not marked complete. Automated tests, the build, the clean install, and the setup
    instructions are done. The manual audio test and the maintainer's MVP walkthrough are still
    outstanding (checklist below).
  - The `v0.1.0` tag and release notes wait for that check.
- M05 was pushed as `c0606f4`.

### Changes

- **AG-025 Activity queries**
  - `src/lib/core/analytics/activity.ts` is pure: grid layout, fixed buckets, streaks, and
    one-sweep grouping by local date.
  - `src/lib/server/services/activity.ts` computes:
    - per-day overall and per-category attempts and correct answers;
    - period totals;
    - active days;
    - sessions started, and measured practice time with its coverage;
    - lifetime current and longest streaks.
  - Attempts are dated by `answered_at` in the profile timezone. Days with no activity are
    explicit zeros, and accuracy with no attempts is `null`.
- **AG-026 Activity grid component**
  - `ActivityGrids.svelte` renders the overall grid and the interval, scale, and chord grids from
    one layout: seven Monday-first rows, and 4, 12 (default), or 53 week columns.
  - Days after today are blank, not zero.
  - Buckets: 0 / 1–9 / 10–29 / 30–59 / 60+, with a legend.
  - Accessibility: each grid is a table with row and column headers. Every cell has a text label
    and a hover title. Each grid is one tab stop: arrows move by day or week, Home/End jump. The
    selection is shared by all grids and opens a details panel that links to History for that date.
- **AG-027 Dashboard**
  - Period KPIs: questions, accuracy with its sample count, active days, and practice time with
    its coverage.
  - Lifetime current and longest streaks.
  - Per-category totals next to each grid.
  - Resume for active sessions, Quick start for each exercise, and the 5 most recent sessions.
  - First-run state with empty grids and a Start training button.
  - No recommendation is shown until M09.
- **AG-028 (automated part)**
  - `tests/e2e/dashboard.e2e.ts` starts its own production server with a brand-new database and
    completes three 10-question sessions, one per exercise. It then checks the exact KPIs, grid
    cells, day details, and recent-session links, restarts the server, and checks everything again.
  - The README has first-use setup instructions.
  - The clean install was verified with `npm ci` in a fresh Linux container.
- **Bugs found during review and fixed:**
  - The month labels widened the Overall grid's columns, so it did not align with the category
    grids. The browser test now also compares pixel positions; it fails without the fix.
  - Visually hidden labels escaped the scroll container, so the year view made a phone page
    scroll sideways.
- Docs: ADR 0010; README (status, first use, test server); roadmap AG-025–AG-027 ticked.

### Tests executed and actual results (2026-11-28, Node 24.22.3)

| Check                                             | Result                                                                                                                      |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify` (macOS)                          | Exit 0: types 0 errors and 0 warnings, lint clean, format clean, build OK                                                   |
| Unit tests                                        | 19 files, 202 passed (13 new: layout, leap year, year and week boundaries, buckets, streaks, DST grouping)                  |
| Integration tests                                 | 5 files, 63 passed (5 new: exact daily, category, and period totals; zero state; DST dating; streaks; unanswered questions) |
| Browser tests (macOS, 2 full runs)                | 160 passed, 24 skipped each run (the 5 dashboard tests run only in desktop Chromium)                                        |
| Clean install + full CI in `node:24.22.3` (Linux) | `npm ci` + `verify` (202 + 63) + all four browser projects: 160 passed, 24 skipped                                          |
| Mutation check                                    | Removing the month-label fix → the alignment test fails; restored                                                           |
| Visual review                                     | Dashboard with about 3,200 seeded attempts: 4 weeks, 12 weeks, and a year, light and dark, 1280 px and 390 px               |

### Manual MVP checklist (AG-028, outstanding — requires the maintainer)

1. `npm ci && npm run build && npm start`, then open http://127.0.0.1:3000.
2. Complete one session each of intervals, scales, and chords, listening to every question.
   Record the browser, OS, audio unlock, playback, replay, stop, volume, and any artefacts.
3. Stop and restart the server, then check that History and the grids show the same counts.

### Known limitations

- Practice time is dated by the session's start day. A session that spans midnight puts its answers
  on both days.
- Each dashboard load reads all attempt timestamps for the lifetime longest streak. This is fine
  for years of local practice; a per-day aggregate can replace it if needed (ADR 0010).
- Statistics arrive in M07, export in M08, and recommendations in M09.
- Unchanged from M05: two tabs on one session each count their practice time; `npm audit` reports
  4 moderate dev-only advisories.

### Next issue

- Maintainer: run the manual MVP checklist above, and approve committing and pushing M06.
- After that, prepare `v0.1.0` release notes and a local tag, with your approval.
- Then **M07 / AG-029 — Analytics service.**

## 2026-11-27 — M05 / AG-020–AG-024

- **Status:** all five issues implemented, with their acceptance criteria covered by automated
  tests. Exit gate met: persistence, retry, history, and timezone tests pass against disposable
  SQLite databases.
- M03/M04 were pushed as `db65ee4`; GitHub CI run 46025954270 is green.

### Changes

- **AG-020 Lifecycle and concurrency**
  - No locking changes were needed: IMMEDIATE transactions already serialize writers (ADR 0009).
  - New proof in `tests/integration/hardening.test.ts`:
    - Two or three connections act as tabs. Covered cases: a repeated create request, different
      answers to the same question, and Finish in one tab followed by an answer and Next in the
      other.
    - A seeded 600-step random mix of create, next, answer, activity, and finish operations
      checks database invariants after every step: one outstanding question at most, no phantom
      attempts, lengths never exceeded, and consistent duration sums.
  - Browser tests:
    - 12 concurrent `next` requests produce one question.
    - 12 concurrent conflicting answers produce one attempt.
    - A second tab answering differently is shown the saved answer.
    - Next after Finish in another tab shows the summary.
    - An answer committed on the server whose response was lost is retried without a duplicate.
  - Client: a 409 on Next now reloads the saved state.
- **AG-021 Time and timezones**
  - `src/lib/core/time/zoned.ts` provides local dates, DST-aware day ranges, and handling of a
    missing midnight, using `Intl` only.
  - Active practice time is an estimate (`ActivityTracker`): visible time, capped 2 minutes after
    the last interaction.
  - Checkpoints are saved per page visit (`session_activity`, migration `0001`). They travel with
    answers and finish, every 30 s, when the page is hidden, and on `pagehide`.
  - The response-time rules are unchanged, with new tests for interrupted and restored questions.
- **AG-022 History and session detail**
  - `/history` has filters (category, status, local dates in the profile timezone) and 20 sessions
    per page. It shows every status (active sessions link to Resume) and uses cards on narrow
    screens.
  - `/sessions/[id]` now shows every answer with its explanation, time, replays, and a Listen
    button that replays the stored audio without contacting the API. It also shows the start and
    end times in the profile timezone, the unanswered count, and the stored configuration
    (`describeConfig`).
- **AG-023 Settings**
  - `/settings` is a form action that also works without JavaScript. It saves theme, timezone
    (validated IANA name, with a "Use <device timezone>" shortcut), default session length,
    instrument (synth only), and default volume.
  - The theme is rendered server-side into `<html data-theme>`.
  - The default length pre-fills new sessions; the volume applies to training, library, and
    replays.
  - Existing sessions are never modified.
- **AG-024 Errors and logging**
  - `src/lib/server/log.ts` writes `[auralgrid]` log lines.
  - Unexpected errors in the API and pages are logged with their stack and an 8-hex reference.
    The browser gets only a generic message and the reference.
  - Training messages and the error page show the reference; the error page also has "Try again".
  - Expected refusals are logged as one line each.
- **Fix found by the settings tests:** SvelteKit's form CSRF check compared the origin including
  the scheme, but adapter-node assumes `https`. Every form submission over plain HTTP returned 403.
  - Fix: the hook's host-based same-origin check now covers all mutations, and refuses form-type
    bodies that have no `Origin`. Kit's check is disabled with `csrf.trustedOrigins: ['*']`.
  - Unit and browser tests cover the fix; details are in ADR 0009.
- Docs: ADR 0009; README (status, logs, security note); roadmap AG-020–AG-024 ticked.

### Tests executed and actual results (2026-11-27, Node 24.22.3)

| Check                                    | Result                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `npm run verify` (macOS)                 | Exit 0: types 0 errors and 0 warnings, lint clean, format clean, build OK                                           |
| Unit tests                               | 18 files, 189 passed                                                                                                |
| Integration tests                        | 4 files, 58 passed (temporary SQLite files, including an upgrade from the first schema)                             |
| Browser tests (macOS, 3 full runs)       | 155 passed, 9 skipped each run (6 skips: settings tests run only in desktop Chromium, as settings are global state) |
| Full CI replay in `node:24.22.3` (Linux) | `npm ci` + `verify` (189 + 58) + all four browser projects with PulseAudio: 155 passed, 9 skipped                   |
| Mutation check                           | Removing the "session has ended" guard on answers → 2 hardening tests fail; restored                                |
| Visual review                            | History, session detail, and settings in light, dark, and 360 px mobile                                             |

Timezone coverage: local midnight (Rome, New York), 23- and 25-hour DST days in both zones, the
skipped midnight in America/Santiago, half-hour and 45-minute offsets, and every day of 2026 in four
zones covered exactly once. History date filters were checked across the Rome DST day.

### Known limitations

- Two tabs open on the same session each count their visible time as practice time.
- Replay counts after a reload only include plays since the reload (unchanged).
- The settings browser tests run only in desktop Chromium: settings are global to the instance and
  the browser projects share one database.
- ~~The dashboard arrives in M06~~ (resolved in M06); statistics in M07; export in M08.
- `npm audit`: unchanged (4 moderate advisories in dev-only drizzle-kit's esbuild, ADR 0007).

### Next issue

- Maintainer: approve committing and pushing M05.
- Then **M06 / AG-025 — Activity queries.** It can reuse `localDateRange` and the profile timezone.

## 2026-11-27 — M03 / AG-010–AG-015 and M04 / AG-016–AG-019

- **Status:** all ten issues implemented, with their automated acceptance criteria passing. Two
  AG-016/AG-017 acceptance items are manual listening checks ("play each scale manually at least
  once"; "major/minor/seventh playback is distinguishable"); see the checklist below.
  The roadmap marks AG-016 and AG-017 complete for their automated criteria only. M03 exit gate:
  met. M04 exit gate: met (all three categories complete and persist through the same API and UI).

### Fix carried over from M02: CI was red after the M02 push

- CI run 46001078452 failed: Linux Firefox's real-audio library tests timed out. Reproduced in a
  `node:24.22.3` container. Firefox's `AudioContext.resume()` never settles without an audio
  device, so the engine waited forever and the UI stayed on "Playing".
- Product fixes, with unit tests: an **unlock timeout** (3 s → `AudioUnlockError`) and an
  **audio-clock stall watchdog** (no clock progress for 2 s → `AudioStalledError`, with notes
  cancelled). The library shows "Audio unavailable" with Retry instead of hanging.
- CI fix: the browser job starts a PulseAudio null sink, so Firefox has an output device. The
  real-audio library tests then pass on Linux (verified in the container).

### Changes

- **AG-010** `src/lib/core/exercises/` (types, common validation, registry, presets, balanced
  scheduler), `src/lib/core/random.ts` (seeded RNG), `src/lib/contracts/` (Zod configuration and
  request schemas, DTOs). Public questions carry no target.
- **AG-011** `src/lib/server/db/` (Drizzle schema with CHECK/UNIQUE/FK constraints and the
  required indexes, connection with foreign keys, WAL, and busy timeout, migrator, idempotent
  profile and exercise seeding). Migration `drizzle/0000_init.sql`; `npm run db:migrate`,
  `npm run db:generate`; `src/env.ts` (`DATABASE_PATH`, `DEFAULT_TIMEZONE`); `init` server hook.
  Driver decision: ADR 0007.
- **AG-012** `src/lib/server/services/training.ts` and `/api/v1/sessions` (create, get, next,
  answers, finish). IMMEDIATE transactions and idempotency throughout. The error format is
  `{ error: { code, message, details? } }`. A same-origin check guards API mutations.
- **AG-013** Interval exercise: ascending, descending, harmonic, and mixed playback, eligible-root
  logic, harmonic unison excluded, and presets "Basic intervals" and "All simple intervals".
- **AG-014** The `TrainingSession` runes state machine, API client, and active-time response timer.
  `/train` (catalog, Resume), `/train/[exercise]` (configuration form), and `/sessions/[id]`
  (training view). Keyboard shortcuts: Space to play, 1–9 to answer, Enter for next. A failed save
  can be retried, and a reload restores the session.
- **AG-015** Session summary: score, accuracy (`—` with no answers), median response time with its
  sample count, per-structure table, missed questions, status explanation, and "Repeat this
  configuration".
- **AG-016** Scale exercise: all 13 scales, ascending, descending, up-and-down, and mixed
  playback, the upper tonic with no doubled turning note, and aliases never offered as answers.
  Four presets.
- **AG-017** Chord exercise: all 12 qualities, root-position harmonic playback, and three presets.
  Arpeggios are not offered until AG-044.
- **AG-018** No new UI or state machine: the registry-driven configuration form and training view
  serve all three categories.
- **AG-019** Tests: every preset is valid and balanced, the target is always an option, custom
  pools are validated across categories, and generator output is pinned by snapshots.
- Docs: ADR 0007 (database driver, migrations, startup) and ADR 0008 (training workflow decisions),
  plus README, `.env.example`, and CI (integration tests and PulseAudio).

### Tests executed and actual results (2026-11-27, Node 24.22.3)

| Check                                    | Result                                                                                                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run verify` (macOS)                 | Exit 0: types 0 errors and 0 warnings, lint clean, format clean, build OK                                                                                                                                     |
| Unit tests                               | 13 files, 158 passed                                                                                                                                                                                          |
| Integration tests                        | 2 files, 36 passed (temporary SQLite files)                                                                                                                                                                   |
| Browser tests (macOS)                    | 105 passed, 3 skipped (the static server-bundle check runs once, in Chromium)                                                                                                                                 |
| Full CI replay in `node:24.22.3` (Linux) | `npm ci` + `verify` + all four browser projects with PulseAudio: 158 + 36 unit/integration; 105 passed, 3 skipped                                                                                             |
| HTTP smoke test (production server)      | 201/200 create idempotency, idempotent next, duplicate answer 200, changed answer 409, malformed 400, missing 404, cross-origin 403, invalid config 400 with details, state preserved across a server restart |
| Mutation checks                          | Removing duplicate-answer handling → 2 integration failures; removing outstanding-question reuse → 3 failures                                                                                                 |
| Visual review                            | Configuration form, question, feedback, summary, and Train catalog in light, dark, and 360 px mobile                                                                                                          |

Browser workflow coverage (silent audio, 4 projects): a complete 10-question interval session, a
complete scale session, and a complete chord session (E2E-02/03/04); keyboard-only operation; reload
after an answer and with an unanswered question, with no duplicates (E2E-05); a failed save
followed by a retry produces one attempt (E2E-06); early finish → Incomplete, no answers →
Abandoned with accuracy `—` (E2E-07); Resume from Train; invalid configurations cannot start;
404 for unknown exercises and sessions.

Bugs found by these tests and fixed: the training view subscribed to `document` during SSR (500
on a direct load of `/sessions/[id]`); the same-origin check compared full origins, but
adapter-node assumes `https` (fixed by comparing hosts, unit-tested).

### Decisions or deviations

- ADR 0007: stable drizzle-orm 0.45.4 + better-sqlite3 13.2.0 (bundled prebuilt binaries;
  `allowScripts` denies its unnecessary `node-gyp` script). `node:sqlite` is supported only by
  Drizzle 1.0 RC.
- ADR 0008: pure generators (IDs added by the service); balanced block scheduler; harmonic unison
  never generated; options in catalog order; playable range A0–C8; host-based origin check;
  silent audio engine for tests; null response time after a reload.
- SvelteKit 3 specifics: env via `src/env.ts` + `$app/env/private`; hook types from
  `@sveltejs/kit/hooks`; `handleError` receives a `kind` discriminant.
- `npm start` and `npm run db:migrate` load `.env` if present (Node's `process.loadEnvFile`);
  the environment takes precedence.

### Manual audio checklist for M04 (outstanding — requires a listener)

- [ ] Play each of the 13 scales at least once (Library, or a Modes / Pentatonic and blues session).
- [ ] Major, minor, and seventh chords are distinguishable in a "Seventh chords" session.
- [ ] Optional: Firefox and Safari desktop; mobile Safari/Chrome unlock on first tap.

### Known limitations

- (Resolved in M05) Active session duration was not measured. Replay counts after a reload only
  include plays since the reload.
- No dashboard, history, statistics, or settings yet (M05–M07). Volume is not persisted. (History,
  settings, and volume: resolved in M05.)
- `npm audit`: 4 moderate advisories in esbuild ≤ 0.24, pulled in by dev-only drizzle-kit and
  affecting esbuild's dev server, which is not used (ADR 0007).
- The Train nav item is not highlighted on `/sessions/[id]` pages.
- (Resolved) CI was red after the M02 push; green again since `db65ee4`.

### Next issue

- M05 (done; see above).

## 2026-11-27 — M02 / AG-005–AG-009

- **Status:** complete. The manual audio check was reported by the maintainer on 2026-11-27:
  "audio works fine in Chrome" (desktop). This closes AG-008 and the M02 exit gate. Other browsers
  and mobile devices have not been checked by ear.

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

### Manual audio checklist (M02)

Result: the maintainer reported that audio works fine in desktop Chrome (2026-11-27).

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
