# AuralGrid v1.0.0 — release notes (candidate rc.2)

**Status: release candidate.** Not tagged and not published. The release stays a candidate until
the open gates below pass and the maintainer approves it (roadmap AG-054).

## What AuralGrid 1.0 is

A self-hosted, single-user ear-training laboratory:

- **Exercises:** interval, scale, chord, and chord progression recognition. Chords can be played
  together or as arpeggios; progressions are voice-led block chords answered as Roman numerals
  (added in rc.2 at the maintainer's request, ADR 0017).
- **Training modes:** adaptive practice with explained choices, and weekly standardized
  assessments.
- **Insight:** activity grids, statistics, mastery states with their evidence, and internal grades.
- **Your data:** stays on your server, with CSV and JSON export and verified backup and restore.

## Install

- **Docker:** `docker compose up -d --build`, then open http://127.0.0.1:3000.
- **Node 24:** `npm ci && npm run build && npm start`.

See the README for configuration, backup and restore, and the security scope (no authentication:
keep it off the public internet).

## Release gates

| Gate                                                                                | Status                                                               |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Automated checks (`npm run verify`: types, lint, format, unit, integration, build)  | Pass                                                                 |
| Browser tests, 4 projects (Linux CI replay with a virtual audio device)             | Pass (see PROGRESS for the latest counts and the one observed flake) |
| Migrations from every earlier schema version                                        | Pass                                                                 |
| Fresh container initializes and migrates; data survives restart and a new container | Pass                                                                 |
| Backup → restore into a fresh environment, counts and sample records compared       | Pass (automated test and Docker procedure)                           |
| Performance: activity and statistics under 500 ms p95 at 100 000 answers            | Pass on Apple M4, thin margin                                        |
| Automated accessibility (WCAG 2.1 A/AA, light and dark, desktop and phone)          | Pass                                                                 |
| Manual listening checklist (`/library/audio-check`), desktop and mobile             | **Open**: requires the maintainer                                    |
| Manual MVP walkthrough (AG-028): three exercises, restart, history and grids        | **Open**: requires the maintainer                                    |
| Screen-reader pass on real devices                                                  | **Open**: recommended                                                |
| Licence selection (MIT proposed)                                                    | **Open**: requires the maintainer's approval                         |

## Known limitations

- **Instruments:** one synthesized instrument; the sampled piano is deferred.
- **Estimates and grades:** AuralGrid's own initial rules, not validated standards.
- **Users:** single user, no authentication. JSON import is not supported.
- **Tests:** one WebKit two-tab browser test flaked once under full load (passed on retry).
