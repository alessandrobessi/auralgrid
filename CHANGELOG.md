# Changelog

All notable changes. Versions follow [Semantic Versioning](https://semver.org/). Milestone (M) and
issue (AG) IDs refer to [`docs/ROADMAP.md`](docs/ROADMAP.md); details and test results per
milestone are in [`docs/PROGRESS.md`](docs/PROGRESS.md).

## [1.0.0-rc.2] — unreleased (release candidate)

Scope revision requested by the maintainer (ADR 0017).

### Added

- **Chord progression recognition:**
  - Ten diatonic progressions in major and minor keys, answered as Roman numerals.
  - Played as voice-led block chords with a bass note, in a key from the configured range.
  - Three presets (major-key, pop, minor-key).
  - Library entries with the chords spelled in the chosen key.
  - Works in practice and adaptive modes, history, statistics (its own confusion matrix),
    progress, export, and the audio check.
- A fifth activity grid on the dashboard, for progressions.

### Changed

- Migration `0004` adds the `progression` category. Migrations now run with foreign keys off
  and are checked with `foreign_key_check` afterwards (SQLite's procedure for table rebuilds).

### Fixed

- The fresh-server browser tests started a server in every browser project, including skipped
  ones. Two projects could then race for the same port.

## [1.0.0-rc.1] — superseded by rc.2

Not tagged or published. See [`docs/RELEASE_NOTES_v1.0.0.md`](docs/RELEASE_NOTES_v1.0.0.md) for
the open release gates.

### Added

- **Deployment (M12):** multi-stage Docker image (non-root, `/data` volume, health check),
  `compose.yaml` publishing to 127.0.0.1 only, and startup configuration validation.
- **Backup and restore (M12):** `npm run db:backup` uses SQLite's online backup API, with an
  integrity check and a counts report. `npm run db:restore` refuses while a server runs and keeps
  the previous database.
- **Audio, accessibility, performance (M11):** in-app audio check of the real synth chain,
  automated WCAG 2.1 A/AA checks, a 100 000-answer benchmark (`npm run bench`), and library
  filters, search, note names, tempo, and chord arpeggios.
- **Progression and mastery (M10):** mastery states with evidence, a Progress page, internal
  grades (Foundations, Recognition, Fluency), and arpeggio playback for chords.
- **Adaptive training (M09):** Beta(1,1) skill estimates per comparable context, an adaptive
  scheduler with exploration, explained picks, and a daily recommendation.
- **Assessments and export (M08):** immutable weekly assessment protocols with separate trends,
  CSV and JSON exports, a visual restyle, a logo, and README screenshots.
- **Statistics (M07):** trends, per-category and per-structure accuracy with uncertainty, response
  times, replays, and a confusion matrix with option exposure.
- **Dashboard (M06):** activity grids (overall and per category), KPIs, streaks, recent sessions,
  and Resume.
- **History and settings (M05):** paginated history with replay, persistent settings,
  timezone-aware days, active practice time, and safe errors with log references.
- **Exercises (M03–M04):** interval, scale, and chord recognition with presets and custom setups;
  answers saved immediately; resumable sessions.
- **Foundation (M01–M02):** SvelteKit 3 / Svelte 5 / TypeScript project, SQLite with migrations,
  music catalogs, and the browser audio engine.

### Changed

- The synth release is shorter (0.07 s) and the level 4 dB higher, after measurements showed
  overlapping sequential notes (M11).
- Statistics queries were reworked to meet the 500 ms target at 100 000 answers (M11).

### Fixed

- Every form submission returned 403 over plain HTTP (M05).
- Several accessibility defects found by automated checks (M11). See `docs/PROGRESS.md`.

## [0.1.0] — MVP (milestones M01–M06)

Not tagged. Practice, history, settings, and the dashboard; see `docs/PROGRESS.md`.
