# ADR 0008 — Training workflow implementation decisions

- Status: Accepted
- Date: 2026-11-27
- Roadmap references: §4, §7, §8.3, M03–M04

## Context

M03 and M04 implement the exercise engine, session API, and training UI. Several details are left
open by the roadmap, or required a local decision.

## Decision

- **Exercise registry.** Each exercise is an `ExerciseDefinition` (structures, supported playback
  modes, validate, generate, explain) in `src/lib/core/exercises/`. The server, the configuration
  form, and the training view are generic over the registry. Adding scales and chords (M04) needed
  no change to the API, the state machine, or the training view.
- **Generation context.** Generators are pure. They receive the scheduler's target and an injected
  RNG, and return the realized question without IDs. The service adds IDs, persists the snapshot,
  and returns the public DTO. This departs slightly from §4.1 (`GenerationContext` with session ID,
  sequence, and ID factory): it keeps identifiers out of pure code.
- **Balanced scheduling.** Practice targets are drawn in shuffled blocks of the pool size, with no
  immediate repeat across block boundaries. The state is derived from the targets already issued,
  so it survives restarts without storage (`SCHEDULER_VERSION = balanced-blocks-1`).
- **Playback rules.** Harmonic unison is never generated (a single sounding pitch). A pool with
  unison and harmonic playback is rejected, and in mixed mode unison is melodic only. Chords offer
  only harmonic playback until arpeggios (AG-044). Options are always shown in catalog order, so
  number shortcuts are predictable.
- **Playable range.** Generated notes stay within A0–C8 (MIDI 21–108). The root range is
  configurable within that range, and a configuration is rejected if any target or playback has no
  playable root.
- **Presets** are versioned (`presetId@version` is stored in the session configuration).
- **Session status on finish.** No answers → `abandoned`. A finite session finished early →
  `incomplete`. An unlimited session with answers, or a finite session with all answers →
  `completed` (finite sessions complete atomically with their last answer).
- **Same-origin check.** For `/api/` mutations, the `Origin` header's host must equal the request
  host. The scheme is not compared, because adapter-node assumes `https` unless `ORIGIN` is set.
  SvelteKit's own CSRF protection additionally blocks cross-site form submissions, so requests
  without `Origin` must send a JSON body.
- **Client state machine** (`src/lib/training/training-session.svelte.ts`). Phases are explicit,
  and controls are derived from them. Answers are shown only after the server confirms them. A
  failed save keeps the selection and retries with the same question ID. A 409 reloads the saved
  state.
- **Timing.** Response time is active foreground time from the end of the first playback to the
  answer, including replays and excluding hidden-tab time. It is `null` for a question restored
  after a reload. After a reload, the replay count only covers plays since the reload. Active
  session duration is not measured yet (AG-021, M05): sessions store `null`.
- **Silent audio for tests.** Setting `localStorage['auralgrid:audio'] = 'silent'` makes the browser
  use an engine that produces no sound and finishes each pattern after 150 ms. It exists only for
  deterministic workflow tests (roadmap §13.3), and it cannot affect stored data beyond the timing
  values a user could report anyway.

## Consequences

- No confirmation dialog is shown when leaving an active session: progress is saved on every
  answer and the Train page offers Resume.
- Scale questions disclose the note count, as documented in roadmap §3.3 and on the Train page.
