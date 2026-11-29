# ADR 0017 — Chord progression recognition (scope revision)

- Status: Accepted
- Date: 2026-11-29
- Roadmap references: §3, §15 (v1.3 "Harmonic progressions and Roman numerals"), §16
- Requested by: the maintainer, after the v1.0.0 release candidate ("there are no exercises to
  train chord progression listening")

## Context

The roadmap placed harmonic progressions in the post-v1 plan (v1.3) and asked not to add them
earlier "unless the maintainer explicitly revises the scope". The maintainer has revised it. This
ADR records what was brought forward and what stays for later.

## Decision

- **A fourth exercise category, `progression`.** Progressions are not added to the chord
  exercise: the statistics rules forbid mixing different answer families in one confusion
  matrix, and adding them would also change what "chord" skills mean.
  - Migration `0004` widens the category CHECK constraints of `exercise_definitions` and
    `assessment_protocols`. SQLite rebuilds those tables to change a CHECK.
  - `migrateDatabase` and `db:migrate` now switch foreign-key enforcement off around migrations,
    SQLite's documented procedure for table rebuilds, which cannot be done inside the migration
    transaction.
  - `PRAGMA foreign_key_check` must then report no violations, or the migration fails. Upgrades
    from every earlier schema are tested.
- **Catalog** (`src/lib/core/music/progressions.ts`): ten common diatonic progressions, named by
  their Roman numerals so that answers do not depend on the key.
  - Six in major keys: I–IV–V–I, I–V–vi–IV, I–vi–IV–V, ii–V–I, I–IV–I–V, vi–IV–I–V.
  - Four in minor keys: i–iv–V–i, i–VI–III–VII, i–VII–VI–V, i–iv–VII–III.
  - Major keys use diatonic triads. Minor keys use natural-minor triads with the harmonic-minor
    major V.
  - The existing catalog version (1.0.0) is unchanged, because no existing entry changed.
- **Sound:** each chord is a bass note (its root, at least a fourth under the other voices) plus
  three upper voices.
  - The upper voices move to the nearest position of the next chord (minimal total movement,
    deterministic), so progressions sound connected. Tests check that no voice leaps more than a
    fourth.
  - Chords are held for two beats with a short gap.
  - The configured root range is the range of **keys**. Every note stays in the playable range.
- **Exercise `progression-recognition`** (version 1.0.0):
  - Playback is `block` only.
  - **Presets:** major-key, pop (four loops of I, IV, V, vi), and minor-key progressions.
  - Practice, adaptive sessions, history, statistics (its own confusion matrix), skills and
    mastery, export, the library (chords spelled in the chosen key), and the audio check all
    work unchanged, through the exercise registry.
- **Not included:**
  - Assessment protocols for progressions (would need a versioned blueprint).
  - Internal-grade requirements on progressions (grades stay `grades-1`).
  - Seventh-chord and secondary-dominant progressions, inversions as answers, and functional
    or cadence exercises. These remain in the post-v1 plan.

## Consequences

- The dashboard shows a fifth activity grid, for progressions.
- Progressions start in the tonic or a closely related chord, but no key is played beforehand.
  Rotations of the same loop (I–V–vi–IV and vi–IV–I–V) are therefore deliberately confusable,
  which is the skill being trained.
- A future progression assessment needs a new protocol ID, and future grade changes need
  `grades-2`.
