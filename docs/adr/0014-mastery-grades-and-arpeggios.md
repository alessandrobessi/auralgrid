# ADR 0014 — Mastery states, internal grades, and chord arpeggios

- Status: Accepted
- Date: 2026-11-28
- Roadmap references: §10.3, §3.4, M10 (AG-041–AG-044)

## Context

M10 turns the skill estimates of ADR 0013 into transparent milestones. It also adds the
arpeggio chord playback that the M04 chord exercise deferred. The roadmap gives initial thresholds
and three internal grades. It leaves open how states attach to contexts, which assessment result
counts for a grade, and where all this is shown.

## Decision

- **Mastery states** (`src/lib/core/adaptive/mastery.ts`, rules `mastery-1`) belong to one skill
  context (category, playback, instrument, exact pool) and use the skill model's evidence
  (`beta-1-1@1`, 90 days of practice and adaptive answers).
  - States are evaluated from the most to the least advanced:
    - **Mastered:** at least 40 answers, an estimate of at least 90%, and at least 80% correct on
      the latest 20 answers.
    - **Proficient:** at least 20 answers and an estimate of at least 75%. This includes
      "Mastered except one condition".
    - **Developing:** at least 20 answers and an estimate below 75%.
    - **Exploring:** 1–19 answers.
    - **Unassessed:** no answers.
  - Below 20 answers the UI shows "Not enough evidence" instead of an estimate. A few correct
    guesses can never produce Mastered; a test covers every count from 1 to 39.
  - Each state carries a plain reason with its numbers, and the next step ("Mastered needs 4 more
    answers, …").
- **Internal grades** (`grades.ts`, `grades-1`): Foundations, Recognition, and Fluency.
  - Each grade is a list of requirements:
    - **Skill requirements:** every answer of a named preset's context at or above a state.
    - **Assessment requirements:** the latest weekly result of a protocol at or above an
      accuracy.
  - The latest weekly result is used, not the best: the grade reflects current performance.
  - `validateGrades` (tested) proves every requirement references an implemented preset or
    protocol.
  - Harmony, Advanced perception, and Mastery are listed as unavailable, never as goals.
  - Grades are labelled internal, and nothing is locked: every exercise stays selectable.
- **Progress page** (`/progress`, linked from Overview and Statistics, not added to the primary
  navigation):
  - **Grades:** progress bars and requirement checklists.
  - **Skills:** a card per context (practised contexts first, then the preset contexts that grades
    refer to) with state, estimate ± standard deviation, evidence, next step, and a Practise
    button. The button starts an adaptive session in that context.
- **Chord arpeggios** (AG-044): the chord exercise offers `arpeggio-up`, `arpeggio-down`, and
  `mixed` playback.
  - **Patterns:** an arpeggio plays one note per beat, in root position, upward from the root or
    downward from the top note.
  - **Mixed playback:** picks an arrangement per question and stores it as the actual playback.
  - **Compatibility:** harmonic generation uses the random source exactly as before, so the
    generator version is unchanged and existing snapshot tests still pass.
  - **Contexts:** each configured playback is its own skill context.
  - **Assessments:** the harmonic-only chord protocol is unchanged. Startup would refuse a
    changed protocol (ADR 0012).

## Consequences

- The thresholds are initial product rules, labelled as such in the UI. Changing them requires a
  new rules version.
- Grade requirements depend on preset contexts. If a preset's pool ever changes, its version
  changes and the grade list must be reviewed in a new `grades-N`.
- Progress reuses the adaptive evidence query, so there is no new storage.
