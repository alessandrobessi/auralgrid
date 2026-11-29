# AuralGrid — Product specification and implementation roadmap

**Status:** Proposed implementation specification  
**Repository:** `auralgrid`  
**Product:** AuralGrid  
**Tagline:** Train your ear. Measure your progress.  
**Target stack:** TypeScript, SvelteKit, Svelte 5  
**Reference product:** https://www.trypitchtrainer.app/ (inspiration only; do not copy its assets, text, or proprietary implementation)  
**Target release:** v1.0.0  
**Planning horizon:** 12 part-time development weeks; estimates are indicative, not commitments.

---

## 0. Instructions for Claude (implementation agent)

You are the implementation partner for AuralGrid. Treat this document as the product specification and development roadmap. Build a maintainable, working application in small, testable increments. The goal is not to generate a large amount of code; it is to deliver a reliable application that a musician can use every day.

### Working protocol

1. Inspect the repository, its existing files, package manager, Git status, and available runtime before making changes. Do not overwrite existing work. If the repository is empty, initialize it with the current official SvelteKit project tooling.
2. Use TypeScript in strict mode, SvelteKit, and Svelte 5. Use Runes (`$state`, `$derived`, `$props`, and `$effect` only where appropriate) for new reactive Svelte code. Do not introduce legacy Svelte reactivity or a separate backend framework.
3. Implement the milestones in order. Complete one issue or small related group at a time. Start with a short plan that identifies files, assumptions, tests, and dependencies. Prefer a working vertical slice to speculative abstractions.
4. Verify package APIs and compatibility against the installed versions and official documentation. Do not invent package versions, CLI flags, APIs, or test results. Commit the lockfile. Use one package manager consistently (npm by default).
5. Keep `README.md`, `docs/ROADMAP.md`, and `docs/PROGRESS.md` current. Record architectural decisions in `docs/adr/` and maintain an explicit list of unresolved questions. This document may be copied to `docs/ROADMAP.md`.
6. Run the relevant checks after each increment. Before marking a milestone complete, run the complete verification suite and record the results. If a check cannot run, report the reason and do not claim that it passed.
7. Do not silently change the product scope, database contracts, security assumptions, or scoring rules. Make reversible local decisions when necessary and document them. Ask the maintainer only when an important decision cannot be inferred from this specification.
8. Never delete user training data, reset a real database, publish a release, push commits, or deploy externally without authorization. Use a disposable database for automated tests. Never commit secrets, local databases, or unlicensed audio assets.
9. At the end of each implementation session, report: completed issue IDs; changed files; checks and actual results; remaining limitations; and the next recommended issue. Do not mark unfinished work as complete.
10. Implement the next requested milestone, not the entire roadmap in one change. Do not leave placeholder functionality that looks complete to a user.

**Initial action:** inspect the repository and implement M01. If M01 is already complete, verify its acceptance criteria and continue with the first incomplete issue.

---

## 1. Product vision

AuralGrid is a personal laboratory for musical perception. It generates listening exercises, records answers, measures progress, and recommends practice based on the user's performance.

The training cycle is:

```mermaid
flowchart LR
    A[Select exercise] --> B[Listen]
    B --> C[Answer]
    C --> D[Receive feedback]
    D --> E[Record attempt]
    E --> F[Analyze performance]
    F --> G[Recommend practice]
    G --> A
```

### 1.1 Product goals

- Provide fast, configurable training for intervals, scales, and chords.
- Make daily training enjoyable and easy to repeat.
- Record each answered question and its context in a persistent database.
- Display separate GitHub-style daily activity grids for each exercise category, with an overall grid.
- Show meaningful statistics about accuracy, response time, mistakes, consistency, and skill development.
- Separate improvements in ability from changes in exercise difficulty by providing comparable assessments.
- Make new exercise types easy to add without rewriting the training interface.
- Remain useful as a personal application without a subscription, external API, or AI service.

### 1.2 Target user and scope

The first release is a single-user, self-hosted web application, with one local user profile. The user can practice with a desktop or mobile browser. The application stores data in a server-side SQLite database. It can run locally or on a trusted private network.

Design the schema so that multi-user support can be added later. Do not implement public registration, payments, social features, or public deployment in v1.0. Do not expose an unauthenticated instance to the public internet. If public hosting becomes a requirement, add authentication and authorization first.

### 1.3 Release scope

| Capability | MVP (M01–M06) | v1.0 (M07–M12) | Later |
|---|---|---|---|
| Intervals | Simple, ascending, descending, harmonic | Improved presets and difficulty | Compound intervals, contextual intervals |
| Scales | Major, minor, pentatonic, blues, modes | Improved playback and presets | Scale-degree identification |
| Chords | Triads, suspended chords, seventh chords | Arpeggios, richer presets, optional samples | Inversions, extended chords, voicing identification |
| Pitch | — | — | Pitch discrimination and reference pitch |
| Progressions | — | — | Cadences and functional harmony |
| Melody and rhythm | — | — | Recognition and transcription |
| Data | Attempts, sessions, history, activity grids | Export, backup, assessment data | Sync and multi-device accounts |
| Analytics | Accuracy, volume, streak, history | Confusion matrices, trends, response time, skill estimates | Advanced psychometric models |
| Training selection | Uniform/balanced practice | Adaptive practice, internal grades | Spaced repetition and calibrated difficulty |
| Audio | Synthesized instrument | Audio refinement; licensed samples if ready | Microphone, MIDI, instrument-specific training |

**MVP exit condition:** the user can complete any of the three main exercise types, reload the browser without losing saved answers, and see accurate activity grids and session history based on real database records.

---

## 2. Technical architecture

### 2.1 Stack and constraints

| Layer | Selection | Rationale |
|---|---|---|
| Application | SvelteKit + Svelte 5 | Server and client in one project |
| Language | TypeScript, strict mode | Shared, type-safe contracts |
| Styles | Tailwind CSS, CSS variables | Responsive design and theme tokens |
| Audio | Tone.js over Web Audio API | Browser audio synthesis and scheduling |
| Music theory | Typed local catalog; Tonal where useful | Explicit exercise definitions; reliable note operations |
| Persistence | SQLite + Drizzle ORM | Simple single-user deployment and migrations |
| SQLite driver | A supported Node SQLite driver, e.g. better-sqlite3 | Persistent database with Node runtime; verify installed compatibility |
| Validation | Zod | Runtime validation at server boundaries |
| Charts | Svelte-rendered SVG; selected D3 utilities when needed | No large chart dependency required for activity grids |
| Unit/integration tests | Vitest | Test pure modules and server services |
| Browser tests | Playwright | Test critical workflows across browser engines |
| Deployment | SvelteKit adapter-node, Docker | Portable long-running server with persistent volume |
| CI | GitHub Actions | Reproducible checks and builds |

Use supported package versions at implementation time. Do not add a dependency unless it has a clear purpose. Verify the supported Node LTS release and pin it in `.nvmrc` or equivalent. Keep the application compatible with the selected Node version in CI and Docker.

### 2.2 Logical architecture

```mermaid
flowchart TB
    subgraph Browser
        UI[Svelte 5 routes and components]
        STATE[Training state machine]
        AUDIO[Audio engine: Tone.js]
        UI --> STATE
        STATE --> AUDIO
        AUDIO --> OUTPUT[Web Audio output]
    end
    subgraph Server[SvelteKit Node server]
        API[Validated HTTP API]
        SESSION[Training service]
        GEN[Exercise generator]
        THEORY[Music theory catalog]
        EVAL[Answer evaluator]
        ANALYTICS[Analytics and adaptive services]
        REPO[Database repositories]
        API --> SESSION
        API --> ANALYTICS
        SESSION --> GEN
        GEN --> THEORY
        SESSION --> EVAL
        SESSION --> REPO
        ANALYTICS --> REPO
        REPO --> DB[(SQLite)]
    end
    STATE <-->|JSON: questions and answers| API
    UI <-->|Server load and statistics| API
```

- The music theory catalog and exercise generation are pure TypeScript modules. They must not import Svelte, Tone.js, database code, or browser globals.
- The audio engine runs only in the browser. Do not import or initialize audio libraries in server-only code or during SSR. Use a client-only dynamic import when needed.
- The server issues questions, evaluates answers, and records the result. The public question payload must not include the correct answer or a named structure that discloses it before submission. MIDI data is necessarily available in the browser; this is not an anti-cheat examination system.
- Server-only modules live under `$lib/server`. Never import them into client bundles. Use SvelteKit server loads for initial page data and JSON endpoints for interactive training operations.
- Use dependency injection for random-number generation, the clock, the audio adapter, and database access where tests need it. Keep abstractions small.
- Use stable identifiers for music structures and exercises. Never use display labels as database keys.

### 2.3 Proposed repository structure

```text
auralgrid/
├── src/
│   ├── lib/
│   │   ├── core/
│   │   │   ├── music/             # MIDI, notes, intervals, scales, chords
│   │   │   ├── exercises/         # contracts, catalog, generators, evaluation
│   │   │   └── analytics/         # pure statistical calculations
│   │   ├── audio/                 # browser engine and instrument adapters
│   │   ├── training/              # client API and state machine (.svelte.ts)
│   │   ├── components/
│   │   │   ├── ui/
│   │   │   ├── training/
│   │   │   ├── dashboard/
│   │   │   └── statistics/
│   │   ├── contracts/             # JSON schemas and DTOs
│   │   └── server/
│   │       ├── db/                # connection, schema, migrations setup
│   │       ├── repositories/
│   │       └── services/          # training, analytics, assessment, adaptation
│   ├── routes/
│   │   ├── +layout.svelte
│   │   ├── +page.server.ts
│   │   ├── +page.svelte
│   │   ├── train/
│   │   │   ├── +page.svelte
│   │   │   └── [exercise]/
│   │   ├── sessions/[id]/
│   │   ├── statistics/
│   │   ├── history/
│   │   ├── library/
│   │   ├── settings/
│   │   └── api/v1/
│   └── app.css
├── static/audio/                  # optional, licensed samples only
├── drizzle/                       # versioned migrations
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
├── docs/
│   ├── ROADMAP.md
│   ├── PROGRESS.md
│   └── adr/
├── scripts/                       # documented backup and restore, if required
├── .github/workflows/ci.yml
├── Dockerfile
├── compose.yaml
├── .env.example
├── drizzle.config.ts
├── README.md
└── package.json
```

The exact file names may change if SvelteKit conventions or implementation simplicity require it. Preserve module boundaries.

---

## 3. Music theory domain

### 3.1 Representation

- Use integer MIDI note numbers in the range 0–127 internally (C4 = MIDI 60, A4 = MIDI 69).
- Use equal temperament and A4 = 440 Hz by default. Frequency in Hz is `440 * 2 ** ((midi - 69) / 12)`.
- Define structures as semitone offsets from a root. Transpose these offsets to generate notes. Note labels are for display only.
- Default practice root range: MIDI 48–71, configurable. Generate only roots for which the entire audio pattern stays within the configured playable range and MIDI limits. Do not clip individual notes; clipping changes the structure.
- Use a seeded or injected random source for reproducible generation in tests. Production questions can use a non-deterministic seed. Save the realized question, not only its seed.
- Keep a versioned catalog. Historical attempts must remain interpretable after a catalog or generator change.

### 3.2 Interval catalog

| ID | Name | Semitones |
|---|---|---:|
| `P1` | Perfect unison | 0 |
| `m2` | Minor second | 1 |
| `M2` | Major second | 2 |
| `m3` | Minor third | 3 |
| `M3` | Major third | 4 |
| `P4` | Perfect fourth | 5 |
| `TT` | Tritone | 6 |
| `P5` | Perfect fifth | 7 |
| `m6` | Minor sixth | 8 |
| `M6` | Major sixth | 9 |
| `m7` | Minor seventh | 10 |
| `M7` | Major seventh | 11 |
| `P8` | Perfect octave | 12 |

Playback modes: ascending, descending, harmonic (simultaneous), and mixed. For descending playback use `[root, root - distance]`. Treat unison as a special case: two repeated notes for melodic playback, one sounding pitch for harmonic playback. Disable harmonic unison by default in exercises where it would be ambiguous. Do not offer augmented fourth and diminished fifth as distinct answers in isolated equal-tempered interval recognition.

Suggested beginner pool: `m3`, `M3`, `P4`, `P5`, `P8`. Intermediate pool: add seconds, sixths, and sevenths. Advanced pool: all valid simple intervals.

### 3.3 Scale catalog

| ID | Name | Semitone offsets |
|---|---|---|
| `major` | Major (Ionian) | 0, 2, 4, 5, 7, 9, 11 |
| `natural-minor` | Natural minor (Aeolian) | 0, 2, 3, 5, 7, 8, 10 |
| `harmonic-minor` | Harmonic minor | 0, 2, 3, 5, 7, 8, 11 |
| `melodic-minor` | Melodic minor (ascending/jazz form) | 0, 2, 3, 5, 7, 9, 11 |
| `major-pentatonic` | Major pentatonic | 0, 2, 4, 7, 9 |
| `minor-pentatonic` | Minor pentatonic | 0, 3, 5, 7, 10 |
| `minor-blues` | Minor blues | 0, 3, 5, 6, 7, 10 |
| `major-blues` | Major blues | 0, 2, 3, 4, 7, 9 |
| `dorian` | Dorian | 0, 2, 3, 5, 7, 9, 10 |
| `phrygian` | Phrygian | 0, 1, 3, 5, 7, 8, 10 |
| `lydian` | Lydian | 0, 2, 4, 6, 7, 9, 11 |
| `mixolydian` | Mixolydian | 0, 2, 4, 5, 7, 9, 10 |
| `locrian` | Locrian | 0, 1, 3, 5, 6, 8, 10 |

Include the upper tonic (offset 12) during full-octave playback. Support ascending, descending, and ascending-then-descending modes; avoid an unintended duplicated turning note. For v1, melodic minor uses the same pitch set in both directions (jazz melodic minor); label this behavior in the UI. Classical melodic minor descending uses natural minor and is a separate future exercise.

Do not include Ionian and major, or Aeolian and natural minor, as separate answers. They are aliases in this context. Keep the root clear when playing modes. Because the number of notes can reveal pentatonic or blues scales, document that complete-scale recognition trains both pitch relationships and note-count recognition; partial-scale tests can be a later feature.

### 3.4 Chord catalog

| ID | Name | Semitone offsets |
|---|---|---|
| `maj` | Major | 0, 4, 7 |
| `min` | Minor | 0, 3, 7 |
| `dim` | Diminished | 0, 3, 6 |
| `aug` | Augmented | 0, 4, 8 |
| `sus2` | Suspended second | 0, 2, 7 |
| `sus4` | Suspended fourth | 0, 5, 7 |
| `maj7` | Major seventh | 0, 4, 7, 11 |
| `min7` | Minor seventh | 0, 3, 7, 10 |
| `dom7` | Dominant seventh | 0, 4, 7, 10 |
| `half-dim7` | Half-diminished seventh | 0, 3, 6, 10 |
| `dim7` | Diminished seventh | 0, 3, 6, 9 |
| `min-maj7` | Minor major seventh | 0, 3, 7, 11 |

MVP: root-position closed voicings, played simultaneously. v1.0: ascending or descending arpeggios and mixed playback. Inversions are post-v1. Use register selection and gain control to keep all answers audible. Do not ask the user to distinguish enharmonically or acoustically equivalent answers. In future inversion exercises, take particular care with symmetric chords and suspended-chord inversions.

### 3.5 Presets

Presets are versioned, immutable configurations from the user's perspective. Starting a session copies the configuration so changes to a preset do not alter historical records.

| Preset | Pool | Mode |
|---|---|---|
| Basic intervals | m3, M3, P4, P5, P8 | Ascending |
| All simple intervals | All eligible simple intervals | Mixed |
| Major vs minor scales | Major, natural minor | Ascending |
| Minor scale family | Natural, harmonic, melodic minor | Ascending |
| Pentatonic and blues | Major/minor pentatonic, major/minor blues | Ascending |
| Modes | Major, natural minor, Dorian, Phrygian, Lydian, Mixolydian, Locrian | Ascending |
| Major vs minor chords | maj, min | Harmonic |
| Triads | maj, min, dim, aug | Harmonic |
| Seventh chords | maj7, min7, dom7, half-dim7, dim7, min-maj7 | Harmonic |
| Custom | User selects at least two valid options | Category-specific |

---

## 4. Exercise engine and session behavior

### 4.1 Shared contracts

The following contracts describe the desired shape, not mandatory verbatim code. Use discriminated unions and Zod schemas to enforce category-specific configuration and runtime validation. Derive TypeScript DTO types from runtime schemas where practical.

```ts
export type Category = 'interval' | 'scale' | 'chord';
export type TrainingMode = 'practice' | 'assessment' | 'adaptive';
export type InstrumentId = 'synth' | 'piano'; // piano optional until licensed samples exist
export type StructureId = string;

export interface AudioEvent {
  midiNotes: number[];
  startMs: number;
  durationMs: number;
  velocity: number; // normalized 0..1
}

export interface AudioPattern {
  instrument: InstrumentId;
  events: AudioEvent[];
  durationMs: number;
}

interface CommonConfig {
  exerciseId: string;
  answerPool: StructureId[];
  rootMinMidi: number;
  rootMaxMidi: number;
  rootMode: 'fixed' | 'random';
  fixedRootMidi?: number;
  instrument: InstrumentId;
  tempoBpm: number;
  questionCount: number | null; // null = unlimited, practice only
  mode: TrainingMode;
}

export type ExerciseConfig = CommonConfig & (
  | { category: 'interval'; playback: 'ascending' | 'descending' | 'harmonic' | 'mixed' }
  | { category: 'scale'; playback: 'ascending' | 'descending' | 'both' | 'mixed' }
  | { category: 'chord'; playback: 'harmonic' | 'arpeggio-up' | 'arpeggio-down' | 'mixed' }
);

export interface AnswerOption {
  id: StructureId;
  label: string;
}

export interface PublicQuestion {
  id: string;
  sessionId: string;
  sequence: number;
  prompt: string;
  category: Category;
  audio: AudioPattern;
  options: AnswerOption[];
}

export interface InternalQuestion extends PublicQuestion {
  target: StructureId;
  rootMidi: number;
  actualPlayback: string;
  generatorVersion: string;
  catalogVersion: string;
}

export interface AnswerSubmission {
  questionId: string;
  selectedAnswer: StructureId;
  responseTimeMs: number | null;
  replayCount: number;
}

export interface AnswerResult {
  attemptId: string;
  questionId: string;
  isCorrect: boolean;
  selectedAnswer: StructureId;
  correctAnswer: StructureId;
  explanation: string;
  rootMidi: number;
}

export interface ExerciseDefinition {
  id: string;
  category: Category;
  name: string;
  version: string;
  generate(config: ExerciseConfig, context: GenerationContext): InternalQuestion;
}
```

The `GenerationContext` supplies session ID, sequence, selected target (when a balanced or adaptive scheduler specifies it), RNG, and ID creation. The evaluator is a pure function. The server validates that the submitted option is one of the persisted options for the issued question.

### 4.2 Generation rules

1. Validate the configuration. Reject pools with fewer than two distinct, supported options; invalid tempos; unsupported instruments; invalid root ranges; and incompatible playback modes.
2. Select a target with a uniform or balanced scheduler for practice. For finite sessions, use shuffled target blocks where possible to avoid accidental target imbalance. Assessment and adaptive modes use their own defined scheduler.
3. Select an actual playback mode if the setting is mixed. Select an eligible root. Generate the complete MIDI pattern and verify bounds.
4. Generate timed audio events. All events must have non-negative start times and positive durations. Use controlled timing and gain.
5. Build the response options in a predictable order for practice and keyboard accessibility. Randomization can be a setting, but assessment option order must be versioned and consistent with its protocol.
6. Persist the issued question with its answer key and audio snapshot on the server. Return the public question DTO only.
7. Accept exactly one scored answer per question. Replaying a question must not change its audio or target.

Default configuration: 20 questions, random roots, synthesized instrument, 100 BPM, category-specific playback, at least two answer options. Initial tempo bounds: 40–240 BPM. Support 10, 20, 50, or unlimited questions. An unlimited session must have a visible Finish button.

### 4.3 Training lifecycle

```mermaid
stateDiagram-v2
    [*] --> Configure
    Configure --> Ready: Create session and issue question
    Ready --> Playing: Play
    Playing --> AwaitingAnswer: Playback complete
    AwaitingAnswer --> Playing: Replay
    AwaitingAnswer --> Submitting: Select answer
    Submitting --> Feedback: Server confirms
    Submitting --> AwaitingAnswer: Recoverable failure
    Feedback --> Ready: Next question
    Feedback --> Complete: Last question / Finish
    Ready --> Complete: Finish practice
    AwaitingAnswer --> Complete: Finish practice
    Complete --> [*]
```

Use an explicit client state machine in a `.svelte.ts` module or equivalent small Svelte 5 state abstraction. Derive controls from the state. Do not allow duplicate submissions or overlapping playback. On navigation, cancel audio, remove event handlers, and release resources.

Practice rules:

- User must initiate playback. Enable answer selection after at least one full playback.
- Replay is permitted and counted as a new play after the initial play. Provide keyboard shortcuts: Space for playback, numbers for options, Enter for Next; do not intercept typing in controls or override normal keyboard accessibility.
- Stop automatic playback before the answer is evaluated or the user navigates away.
- After submission, show correct/incorrect status, correct label, short explanation, and the score so far. The user may replay the correct structure after feedback; do not count these plays as pre-answer replays.
- Do not silently move to the next question before the server confirms the answer. Preserve the selected option if a save fails, and allow retry with the same question ID.
- Persist answers immediately, not only at session completion. On refresh, reload the active session and the unanswered question or last result. Do not create a second scored attempt.
- Finishing a practice session with no answers is permitted but does not count as activity. An abandoned or skipped question is not a wrong answer. Explicitly label the session as incomplete/abandoned when appropriate.
- A finite session is complete when its required number of scored answers has been recorded. Manual early finish yields an incomplete session; an unlimited session is complete when manually finished with at least one scored answer.

Response time: measure elapsed active foreground time from completion of the first playback to selection of the answer, including pre-answer replay time. Exclude time while the document is hidden. Use a monotonic browser clock. If a reload or interruption makes timing unreliable, store null rather than invent a value. The server records its own UTC timestamps. Response timing and replay counts are client-reported and are not security-sensitive.

---

## 5. Audio engine

### 5.1 Interface

```ts
export interface AudioEngine {
  unlock(): Promise<void>;
  play(pattern: AudioPattern, signal?: AbortSignal): Promise<void>;
  stop(): void;
  setVolume(value: number): void;
  dispose(): void;
}
```

`play` resolves when scheduled playback has finished (or rejects with a documented cancellation/error). Its completion drives the training state. Abstract the implementation behind this interface so tests can use a fake audio engine.

### 5.2 Requirements

- Initialize and resume the audio context in response to a user gesture (Play/Start Audio). Provide a visible error and retry if the context remains suspended.
- Use a polyphonic synth with a neutral, pleasant tone for the MVP. Use a gain envelope to prevent clicks. Keep master volume adjustable, default to a conservative level, and ensure chords do not clip.
- Schedule notes with audio-context time, not UI timers for note onsets. Support simultaneous notes and independent overlapping events.
- Do not create a new audio context or synth per question. Reuse resources. Cancel outstanding events on stop and dispose them on teardown.
- Play identical question patterns on replay. A metronome is not required for the initial recognition exercises.
- Use no external network request to generate synth audio. If optional samples are included, preload them when selected, display loading state, and fall back to the synth if loading fails. Store only samples whose license permits redistribution and provide attribution.
- Test major desktop browsers and mobile Safari/Chrome manually for audio unlock, replay, volume, cancellation, and navigation. Browser automation can verify scheduling calls and state transitions but cannot certify audible quality.
- Provide a simple visual playback indicator. Do not display the note names, pitches, or a piano keyboard before the answer if those would reveal it.

Suggested initial timing: quarter-note duration `60000 / tempoBpm`, a short gap or release envelope between sequential notes, a sustained chord of approximately two beats. Treat these as configurable design defaults; adjust after listening tests.

---

## 6. Database and persistence

### 6.1 Database rules

- Use SQLite with versioned Drizzle migrations. Enable foreign keys for each connection. Consider WAL mode and a bounded busy timeout for the selected driver; verify behavior with the deployment filesystem.
- Store timestamps as UTC integer Unix milliseconds. Store an IANA timezone in the user profile. Default to the user's configured/browser timezone on initial setup; use `Europe/Rome` only as a reasonable local fallback if explicitly configured.
- Store an immutable question snapshot and session configuration. Never recompute historical correctness from a changed catalog.
- Use transactions for operations that change multiple tables. Use constraints to prevent duplicate attempts and invalid references.
- Use generated text IDs (UUIDs or another documented collision-resistant format) consistently. Avoid mutable IDs and label-based keys.
- Exclude SQLite files, WAL files, and backups from version control. Provide `DATABASE_PATH` and a documented persistent data directory. Never reset a live database automatically.

### 6.2 Logical schema

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : owns
    EXERCISE_DEFINITIONS ||--o{ SESSIONS : defines
    SESSIONS ||--o{ QUESTIONS : contains
    QUESTIONS ||--o| ATTEMPTS : receives
    USERS ||--o{ SKILL_STATES : estimates
    USERS ||--o{ USER_SETTINGS : configures
    ASSESSMENT_PROTOCOLS ||--o{ SESSIONS : standardizes
```

Implement the following schema with migrations. Column names may follow project naming conventions. JSON columns use serialized, validated JSON or Drizzle's supported JSON mapping for SQLite.

| Table | Columns and constraints |
|---|---|
| `users` | `id` PK, `display_name`, `timezone`, `created_at`, `updated_at` |
| `exercise_definitions` | `id` PK (stable exercise ID), `category`, `name`, `current_version`, `active` |
| `sessions` | `id` PK, `user_id` FK, `exercise_id` FK, `exercise_version`, `mode`, `config_json`, `status` (`active`, `completed`, `incomplete`, `abandoned`), `started_at`, nullable `ended_at`, nullable `assessment_protocol_id` FK, nullable `active_duration_ms` |
| `questions` | `id` PK, `session_id` FK, `sequence`, `target_id`, `root_midi`, `actual_playback`, `audio_json`, `options_json`, `generator_version`, `catalog_version`, `issued_at`; unique (`session_id`, `sequence`) |
| `attempts` | `id` PK, `question_id` FK unique, `selected_answer_id`, `is_correct`, nullable `response_time_ms`, `replay_count`, `answered_at`; one scored attempt per question |
| `skill_states` | `user_id` FK, `skill_key`, `model_version`, `estimate`, `sample_count`, `updated_at`; composite PK (`user_id`, `skill_key`, `model_version`); derived/cache, not source of truth |
| `user_settings` | `user_id` FK, `key`, `value_json`, `updated_at`; composite PK (`user_id`, `key`) |
| `assessment_protocols` | `id` PK, `category`, `version`, `config_json`, `blueprint_json`, `created_at`; immutable once used |

For MVP, add the first five tables and `user_settings`. Introduce assessment and skill-state tables through new migrations in later milestones. A local profile can be seeded idempotently; avoid accepting arbitrary user IDs from client requests.

Required indexes: sessions `(user_id, started_at)`, sessions `(user_id, exercise_id, started_at)`, questions `(session_id, sequence)` unique, attempts `(question_id)` unique, attempts `(answered_at)`. Add further indexes only after inspecting query plans and benchmark results.

### 6.3 Persistence semantics

- Issuing the next question is idempotent while an unanswered question exists. In a transaction, check the session status and question limit, return the existing unanswered question, or create exactly one new question. Handle a concurrent request by returning the existing row rather than generating a second question.
- On answer submission, verify ownership, session status, option validity, and question ID. Persist the answer and any session completion status atomically. If the same answer is submitted again, return the original result. If a different answer is submitted for an already answered question, return a conflict and the client should reload state.
- The source of truth for statistics is the committed attempt joined to its question and session. Derive counts from these records. Do not maintain fragile manual counters on the user profile.
- Session time and response time are different measures. Track active practice duration as an explicitly documented estimate using foreground active intervals or periodic checkpoints; persist it independently of answer latency. Interrupted sessions may have incomplete duration. Do not label response-time sums as total practice time.
- Store the realized configuration and structure IDs. Preserve the displayed options and audio event data so a historical question can be replayed and inspected.
- For v1.0, support CSV attempts export and a versioned JSON export with sessions, questions, attempts, settings, and relevant protocol metadata. Implement database backup/restore separately from export. JSON import is not required for v1.0 unless added with validation and migration tests.

---

## 7. HTTP API and application routes

### 7.1 API contracts

Use JSON endpoints under `/api/v1` for mutable training operations. Use a consistent success format (plain DTOs) and error format `{ error: { code, message, details? } }`. Use HTTP 400 for malformed/invalid payloads, 404 for absent or inaccessible resources, 409 for conflicting lifecycle actions, and 500 for unexpected failures. Do not expose SQL details or stack traces to the browser.

| Method and path | Request | Response / behavior |
|---|---|---|
| `POST /api/v1/sessions` | Validated `ExerciseConfig`, client-generated request ID | 201 session DTO; same creation ID returns same session; issue first question separately |
| `GET /api/v1/sessions/:id` | — | Session status, configuration, score, current question or last result |
| `POST /api/v1/sessions/:id/next` | Empty body | Public question, or explicit completion state if limit reached |
| `POST /api/v1/sessions/:id/answers` | `AnswerSubmission` | Persisted `AnswerResult`; idempotent for same answer |
| `POST /api/v1/sessions/:id/finish` | Optional reason and validated active duration | Final session summary; idempotent |
| `GET /api/v1/activity` | `from`, `to`, `category?` | Daily date/count/correct/duration data; range bounded to a documented limit |
| `GET /api/v1/statistics` | Date range, category, mode, preset/protocol, optional structure filters | Aggregated statistics DTO; no raw database records unless required |
| `GET /api/v1/export?format=csv` | Optional validated filters | CSV download (v1.0) |
| `GET /api/v1/export?format=json` | — | Versioned JSON download (v1.0) |

Add a unique request ID to session creation persistence (e.g. `sessions.creation_request_id`, unique per user), or implement an equivalent idempotency table. Include this in the database migration; it is not shown in the minimal logical columns above.

Server loads may call analytics services directly rather than make HTTP requests to the same server. Do not duplicate query logic. Use same-origin mutation requests, validate Origin for browser mutations as appropriate, and restrict trusted host exposure. Public deployment requires a separate security review and auth design.

### 7.2 Pages

| Route | Purpose |
|---|---|
| `/` | Dashboard: activity grids, KPIs, resume active session, start training |
| `/train` | Exercise catalog and presets |
| `/train/[exercise]` | Category-specific settings and Start action |
| `/sessions/[id]` | Active training or completed-session summary |
| `/statistics` | Filterable trends, skill breakdown, confusion matrix, assessments |
| `/history` | Paginated session history and links to details |
| `/library` | Reference catalog with labels, formulas, and audio examples |
| `/settings` | Theme, timezone, instrument, volume, exports, data-management instructions |

For MVP, library and settings may contain only the features necessary to practice and set the profile timezone/volume. Finish the full reference library by v1.0.

---

## 8. User interface and user experience

### 8.1 Design system

Use a clean, compact, responsive interface inspired by GitHub activity grids and modern training tools. Do not copy their branding or layouts literally. Provide light and dark themes with accessible contrast. Use semantic HTML, consistent spacing, a restrained accent color, and a readable monospace font only for numerical data when useful. Respect reduced-motion preferences.

Navigation: Overview, Train, Statistics, History, Library, Settings. Provide a mobile layout without horizontal page overflow. Training controls must be easy to use with a keyboard or touch input. Show loading, empty, error, and success states for all data-dependent pages. Do not render misleading zero statistics when a database query fails.

### 8.2 Home dashboard

```text
┌──────────────────────────────────────────────────────────┐
│ AuralGrid    Overview   Train   Statistics   History     │
├──────────────────────────────────────────────────────────┤
│ Questions      Accuracy      Active days      Streak      │
│ 1,482          78.4%         42               8 days      │
│                                                          │
│ Training activity                     Last 12 weeks  ▾  │
│ Overall     ░░▒▓░▒▒░▓░░▓░▒░▓░▓▓                         │
│ Intervals   ▒░▓▓░░░▒▒░░▒░▓▒░░▓                         │
│ Scales      ░▒░░▓▒▒░░▒░░░▓░▒░░                         │
│ Chords      ░░▒░░▓░░▒░▓▒░░▓░░▒                         │
│                                         Less ░▒▓ More   │
│                                                          │
│ Continue training               Recommended practice    │
│ [Intervals: basic]              [Seventh chords]         │
│ [Scales]                        [Start practice]         │
│ [Chords]                                                │
│                                                          │
│ Recent sessions                 Weekly assessment       │
└──────────────────────────────────────────────────────────┘
```

All numbers and patterns above are illustrative, not real data.

Dashboard requirements:

- Display an overall activity grid and one grid for each of intervals, scales, and chords. Each grid has seven day rows and one column per calendar week, with aligned dates. Week starts Monday. Default view: trailing 12 weeks. Also support 4 weeks and a year (up to 53 columns depending on the calendar alignment).
- Each cell represents a local calendar day in the configured profile timezone. Blank/out-of-range dates are different from valid zero-activity dates. Use timezone-aware date calculations; do not assume every local day lasts exactly 24 hours.
- Cell intensity represents the number of scored attempts, not accuracy. Use fixed, documented buckets consistently across categories: 0, 1–9, 10–29, 30–59, and 60+ attempts. Keep a legend visible. A separate accuracy mode may be added later; do not mix the metrics in one color scale.
- Show a tooltip or accessible detail on focus/tap: date, count, correct count, accuracy, and practice duration if measurable. Selecting a date opens day details or filters session history.
- Use descriptive labels or accessible tables for grid data, visible focus states, and a navigable keyboard interaction. Do not require the user to distinguish green shades to read the data.
- Display overall totals, per-category accuracy with sample count, active days, current streak, longest streak, and recent sessions. Label each time window. Use a consistent selected period for summary KPIs, or explicitly label lifetime metrics.
- If a session is active, offer Resume. Offer a quick Start button for each exercise category. Show the recommended practice only when adaptation is implemented, with a clear explanation of why it was selected.
- Empty state: display valid zero-activity grids and a clear link to the first practice session. Accuracy with zero attempts is `—`, not 0% or 100%.

### 8.3 Training screen

```text
┌───────────────────────────────────────────────────┐
│ CHORD RECOGNITION                Question 7 / 20   │
│ ━━━━━━━━━━━─────────────────────────────────────  │
│                                                   │
│             Which chord do you hear?               │
│                                                   │
│                   [ ▶ Play ]                       │
│               Replay count: 0   Volume             │
│                                                   │
│ [1 Major]             [2 Minor]                   │
│ [3 Major 7th]         [4 Minor 7th]                │
│ [5 Dominant 7th]      [6 Half-diminished]          │
│                                                   │
│ Feedback appears after the answer.                │
│ Correct: 5   Incorrect: 1           [Finish]      │
└───────────────────────────────────────────────────┘
```

Configuration screen: select a preset or custom pool, root range, playback mode, tempo, available instrument, and question count. Validate invalid combinations before starting. Show a short explanation of each configuration option. A preset should be usable without adjusting any settings.

Training screen: show question number, total (or unlimited), play/replay, answer options, progress, and feedback. Provide a confirmation before leaving an active session when appropriate, but preserve progress without requiring a confirmation dialog. On a network error, do not claim the answer was saved; retry safely. Provide both text and color for correct/incorrect feedback.

Session summary: show correct/total, percentage, active duration if available, per-structure counts, missed questions, response times, and options to repeat the same configuration, practice errors, or return to Home. Practice errors is optional until the adaptive milestone.

### 8.4 Library and settings

The library lists each musical structure, semitone offsets, a concise explanation, and an audio example. Include category filters. Use the same audio engine; listening in the library must not count as a scored attempt.

Settings: theme (system/light/dark), default instrument, volume, timezone, and default session length. Save persistent preferences to the profile when appropriate; volume may also be cached locally. Provide export and backup instructions. Clearly state the scope of any destructive operation; destructive database reset is not a normal UI feature.

---

## 9. Learning analytics

### 9.1 Metric definitions

Use committed, scored attempts only. Keep calculations in pure, tested modules where possible and share the same definitions across pages and API endpoints.

| Metric | Definition |
|---|---|
| Attempts | Count of scored attempts in scope |
| Accuracy | Correct attempts / scored attempts; null if denominator is zero |
| First-attempt accuracy | Same as accuracy in v1 because each question has only one scored answer; do not display a redundant second metric |
| Active days | Number of distinct local calendar dates with at least one attempt |
| Current streak | Consecutive active local days ending today, or yesterday if today has no activity yet; otherwise zero |
| Longest streak | Maximum length of a run of consecutive active dates |
| Median response time | Median of non-null response times, with sample count |
| Mean replays | Sum of pre-answer replay counts / scored attempts |
| No-replay accuracy | Correct answers among attempts with replay count zero / count of such attempts |
| Practice duration | Sum of measured active session intervals or session estimates, with coverage information; never use answer latency as a substitute |
| Rolling accuracy | Sum of correct attempts / sum of attempts over a specified trailing interval; null when no data |
| Skill accuracy | Correct attempts for the target structure / attempts for that target |
| Confusion | Counts and row-normalized proportions for each target/selected pair |

Use half-open UTC intervals `[start, end)` after converting local date boundaries. A local day with no attempts is an explicit zero for volume and null for accuracy. Never average daily percentages to compute overall accuracy; aggregate numerators and denominators. Round values only for display. Show sample counts next to percentages, especially for small groups.

### 9.2 Statistics page

Provide a global date range (7, 30, 90, 365 days, all time; custom optional) and category filter. Provide mode, preset/protocol, instrument, playback, and structure filters as the underlying data becomes available. All charts must reflect the selected filters, unless clearly labeled otherwise.

Required visualizations:

1. Training volume over time (daily/weekly bars).
2. Accuracy trend (daily or weekly weighted accuracy, 7-day rolling trend; no interpolation across no-data intervals).
3. Per-structure accuracy and attempt count, sortable by weakest, strongest, or most practiced.
4. Confusion matrix, with correct target on rows and selected answer on columns. Default to counts or row-normalized proportions with a toggle; show row totals and distinguish unobserved cells from genuine zeros.
5. Median response time by category and structure, with sample counts.
6. Replay frequency and no-replay accuracy.
7. Standardized assessment trend (separate from practice and adaptive scores).
8. Skill estimates and recommendations after adaptation is implemented.

Confusion matrices with different answer pools require interpretation. Prefer filters for comparable configurations. A structure that was never offered as an answer is not evidence that the user never confuses it with another structure. Show option-exposure information or a warning for mixed pools. Do not combine chord IDs, scale IDs, and interval IDs in a single confusion matrix.

### 9.3 Comparable weekly assessments

An improving user may receive more difficult practice and score lower. Adaptive practice accuracy is not a stable measure of improvement. Introduce standardized assessment protocols with fixed configuration, balanced target counts, a fixed answer pool, a fixed register distribution, and versioned playback settings.

Proposed first protocols:

| Protocol | Targets | Items | Mode |
|---|---|---:|---|
| `interval-foundation-v1` | m3, M3, P4, P5, P8 | 20 (4 per target) | Ascending |
| `scale-foundation-v1` | major, natural-minor, harmonic-minor, melodic-minor | 24 (6 per target) | Ascending |
| `chord-foundation-v1` | maj, min, dim, aug, maj7, min7, dom7, half-dim7 | 32 (4 per target) | Harmonic, root position |

Use the synthesized instrument and fixed tempo per protocol. Balance roots across the allowed range as far as practical. Shuffle question order with a new seed on each assessment while preserving the blueprint. Allow exactly one playback per question. Suppress correctness feedback until completion. Do not reveal scores during the assessment. Mark a protocol incomplete if interrupted before the required number of answers, and exclude incomplete runs from the assessment trend. Store the attempts for history. Keep timing rules consistent across sessions.

Compare only results with the same protocol version. Display assessment accuracy, counts, median response time, and date. Show chance-level reference (`1 / number of options` for a constant pool) where appropriate. Allow repeat assessment, but label multiple attempts in the same week; do not silently select the best score as the weekly measurement. Define the first completed assessment of each protocol/week as the default weekly result.

### 9.4 Uncertainty

For v1.0, use Wilson intervals for observed accuracy when displaying a frequentist interval, or clearly labeled Bayesian credible intervals for the mastery estimate. Do not imply that small differences are statistically significant. These intervals are approximate summaries; repeated attempts by one musician can be dependent. Report sample size and configuration. Separate missing data from low performance.

### 9.5 History and data export

Show session date, category, preset/configuration, mode, scored answers, accuracy, duration, and lifecycle status. Paginate history. Session details include the original question configuration and attempt results. Permit playback of a historical question without creating another attempt.

CSV export must include stable IDs, UTC timestamps, category, configuration/version references, target, selected answer, correctness, response time, replay count, root, actual playback, and instrument. Use safe CSV escaping, including formula-injection protection for user-controlled text fields. JSON export includes a schema version. Export does not change the database.

---

## 10. Adaptive training and mastery

### 10.1 Baseline model

Do not begin with machine learning infrastructure. Implement a deterministic and explainable scheduler using historical attempts. Keep it independent of the UI.

For a comparable skill context, maintain successes C and failures F and use a Beta(1,1) prior:

```
posterior = Beta(1 + C, 1 + F)
estimatedAccuracy = (1 + C) / (2 + C + F)
```

Example: 18 correct and 2 incorrect gives a posterior mean of 19/22 (about 86%). This is a smoothed estimate of success, not a standardized musical ability rating. It assumes comparable item difficulty and does not correct for guessing or forgetting.

Define a skill key with at least category, target structure, playback mode, and a versioned difficulty/answer-pool profile. Do not mix results from a two-option practice with a twelve-option practice and claim they measure the same difficulty. Use explicit comparable preset IDs or a stable normalized configuration fingerprint. Treat assessments separately. When comparing instruments, make that dimension explicit. For v1, compute estimates from compatible attempts (optionally a documented trailing 90-day window); model version and observation window must be recorded.

### 10.2 Scheduler

For the current compatible exercise configuration:

- Select targets only from its eligible answer pool. Use balanced exploration when there is little or no data.
- Reserve 25% of selections for uniform exploration. Use weighted weakness and uncertainty for the other 75%.
- An initial weight can be `max(0.05, 1 - posteriorMean) + 1 / sqrt(n + 1)`, where n is the compatible sample count. Normalize weights over the eligible targets.
- Use injectable RNG and deterministic tests. Avoid repeating the same target more than twice in a row when other eligible targets exist. Keep feedback and replay behavior the same as ordinary practice.
- Report why a target or session was recommended: low accuracy, insufficient evidence, or frequent confusion. Never use a metric without the matching context/sample count.
- Assessments always use the fixed blueprint; adaptive scheduling must never modify an assessment.

The 25% fraction and weight formula are proposed product defaults. Keep them in a versioned configuration and adjust only after observing real training data. Store the scheduler version in the session configuration.

### 10.3 Mastery and progression

Use transparent skill states as motivation, not external music qualifications. Proposed internal states:

| State | Initial criterion in a comparable context |
|---|---|
| Unassessed | No scored answers |
| Exploring | Fewer than 20 scored answers |
| Developing | At least 20 attempts and estimated accuracy below 75% |
| Proficient | At least 20 attempts and estimated accuracy at least 75% but below 90% |
| Mastered | At least 40 attempts, estimated accuracy at least 90%, and at least 80% observed accuracy on the latest 20 compatible attempts |

If the user meets the Proficient threshold but not the full Mastered condition, remain Proficient. Evaluate states in descending order of achievement. Label the thresholds as initial product rules. They are not validated psychometric standards.

Add difficulty tiers based on presets rather than arbitrary numerical difficulty. Suggested internal grades: Foundations, Recognition, Fluency, Harmony, Advanced Perception, Mastery. For v1, implement the first three as optional achievement indicators based on explicit versioned lists of required skills and standardized protocol results. Later grades need future exercise types and must not be shown as attainable until implemented. The user can freely select any exercise regardless of grade. Do not impose locked progression on the initial release.

### 10.4 Later analytical work

After collecting sufficient data, evaluate spaced repetition, time-decayed estimates, Bayesian Knowledge Tracing, or Item Response Theory. Establish the data requirements and a comparison baseline before implementing these models. Avoid implying that AI is necessary for adaptive training.

---

## 11. Non-functional requirements

| Area | Requirement |
|---|---|
| Reliability | A confirmed answer survives a browser refresh and server restart. A retried request does not create duplicates. |
| Responsiveness | Audio playback and answer feedback feel immediate. Use local audio synthesis and do not fetch audio per question. |
| Performance | Initial target on a documented reference machine: activity/statistics query under 500 ms p95 with 100,000 seeded attempts for a one-year range; measure, report, and optimize if necessary. This is a target, not a measured result. |
| Accessibility | Keyboard navigation, visible focus, labels, contrast, text feedback, reduced motion. Sound is essential to listening exercises; make the rest of the interface accessible. |
| Privacy | All training data stays in the self-hosted application. No analytics trackers, external AI API, or unnecessary telemetry. |
| Security | Server-side validation, parameterized ORM queries, same-origin mutations, local profile resolution, no secrets in bundles, no publicly exposed unauthenticated service. |
| Data integrity | Foreign keys, migrations, constraints, transactions, backup/restore, idempotency, and immutable historical snapshots. |
| Maintainability | Strict types, small domain modules, documented interfaces, reproducible tests, no duplication of statistical formulas. |
| Portability | Node runtime and Docker deployment; local persistent data directory with documented permissions. |
| Compatibility | Test current Chromium, Firefox, WebKit and manual mobile audio on available devices. Clearly record untested environments. |

Do not optimize prematurely. Store each attempt and compute SQL aggregates until a measured bottleneck warrants daily aggregates or caching. If caching is added, make it rebuildable from the source records.

---

## 12. Development roadmap and issue backlog

Implement the milestones in sequence. Weeks are indicative planning units. If a milestone requires more effort, keep its acceptance criteria intact and revise the schedule. The dependency chain is M01 → M02 → M03 → M04 → M05 → M06 (MVP) → M07 → M08 → M09 → M10 → M11 → M12 (v1.0).

Build persistence in the first vertical slice rather than waiting until all exercise types are implemented. This reduces the risk of discovering integration problems late.

### M01 — Project foundation (week 1)

**Goal:** runnable repository with reproducible development and CI workflows.

- [x] **AG-001 — Bootstrap project.** Initialize minimal SvelteKit + Svelte 5 + strict TypeScript; select npm; pin supported Node version; commit lockfile. Acceptance: clean checkout can install dependencies and start the dev server using documented commands.
- [x] **AG-002 — Establish quality gates.** Configure formatter, linter, Svelte/type checking, Vitest, Playwright, and CI. Acceptance: a baseline test passes; CI runs lint, format check, type check, unit tests, and build; add browser test job or documented command.
- [x] **AG-003 — Application shell.** Implement navigation, theme tokens, responsive layout, base button/input styles, empty home/train/statistics pages that clearly state their status. Acceptance: pages render without console or SSR errors and keyboard navigation works.
- [x] **AG-004 — Architecture documentation.** Record ADRs for single-user deployment, SQLite, server-side question generation, and audio separation. Create README, roadmap, progress log, `.env.example`, and `.gitignore`. Acceptance: contributor can understand the stack and data location without inspecting source code.

**Exit gate:** `npm ci` and documented checks/build succeed; no user data is created outside the configured data directory; CI configuration is committed.

### M02 — Music domain and audio engine (week 2)

**Goal:** generate valid musical structures and play them reliably in a browser.

- [x] **AG-005 — MIDI utilities.** Implement MIDI validation, transposition, frequency conversion, note display, eligible-root calculations. Acceptance: tests cover C4 = 60, A4 = 440 Hz, octave frequency doubling, descending offsets, invalid bounds.
- [x] **AG-006 — Music catalogs.** Add every interval, scale, and chord from section 3, with stable IDs, versions, labels, and descriptions. Acceptance: tests verify expected arrays, uniqueness, aliases, and valid range of offsets.
- [x] **AG-007 — Audio pattern builder.** Implement sequential and simultaneous timed events, upper tonic, ascending/descending/both patterns, and deterministic generation. Acceptance: event timing, note bounds, and turning notes pass unit tests.
- [x] **AG-008 — Browser audio adapter.** Implement Tone.js synth, unlock, play, replay, stop, volume, cancellation, disposal, and error state. Acceptance: audible basic notes and chords in manual desktop test; fake adapter tests verify lifecycle; server build does not initialize Web Audio.
- [x] **AG-009 — Library preview/developer harness.** Provide a simple route or component to play catalog examples. Acceptance: user can play a major scale, a minor third, and a minor seventh chord; no database activity is created.

**Exit gate:** music tests pass, sample playback works, cancellation prevents overlapping questions, and manual audio observations are recorded.

### M03 — First end-to-end exercise: intervals (week 3)

**Goal:** complete, persist, and resume a real interval training session.

- [x] **AG-010 — Shared exercise contracts.** Implement Zod config schemas, public/internal question DTOs, registry, injected RNG, and evaluator. Acceptance: invalid options, incompatible modes, and invalid root ranges are rejected; public DTO omits target.
- [x] **AG-011 — Database foundation.** Configure Drizzle and SQLite, initial migrations, profile seed, repositories, isolated test database. Acceptance: migrate a fresh database twice safely; foreign keys and unique constraints are tested; real data is ignored by Git.
- [x] **AG-012 — Session API.** Implement create/get/next/answer/finish endpoints with transactions and idempotency. Acceptance: duplicate submissions return one persisted result; changed answer returns conflict; restart preserves state; invalid options are rejected.
- [x] **AG-013 — Interval generator and presets.** Implement the interval catalog exercise with ascending, descending, harmonic, mixed playback and eligible-root logic. Acceptance: property-style tests verify every target, direction, boundary, and answer membership.
- [x] **AG-014 — Training UI and state machine.** Implement configuration, playback, feedback, score, next, finish, keyboard input, retry, and reload behavior. Acceptance: Playwright test completes an interval session with fake audio; server-backed reload restores progress.
- [x] **AG-015 — Session summary.** Show scored totals and results after completion or early finish. Acceptance: zero-attempt session has null accuracy; incomplete/completed status follows the rules in section 4.

**Exit gate:** a real interval session works from browser to SQLite, survives restart, and has automated end-to-end coverage. Do not proceed until this vertical slice is stable.

### M04 — Scale and chord exercises (week 4)

**Goal:** extend the common engine without duplicating training UI.

- [x] **AG-016 — Scale recognition.** Implement scale catalog, presets, full-octave patterns, ascending/descending/both/mixed modes, alias handling. Acceptance: tests verify every scale, root, upper tonic, and direction; play each scale manually at least once.
- [x] **AG-017 — Chord quality recognition.** Implement all listed chord qualities and root-position harmonic playback. Acceptance: each target produces the correct pitch offsets, options, and bounded notes; manual major/minor/seventh playback is distinguishable.
- [x] **AG-018 — Reusable configuration and UI.** Extend the exercise selection and configuration screens to all categories. Acceptance: all three categories use the same session workflow; no copy of the training state machine is introduced.
- [x] **AG-019 — Preset and generation tests.** Add balanced target selection tests, custom answer pool validation, and generator version snapshots. Acceptance: generated target is always present in the answer options; each preset works with at least two valid options.

**Exit gate:** interval, scale, and chord sessions can all be completed and persisted using the same API and UI.

### M05 — Persistence hardening and history (week 5)

**Goal:** make real training data reliable and inspectable.

- [x] **AG-020 — Lifecycle and concurrency hardening.** Test repeated create/next/answer/finish requests, multi-tab conflicting actions, restart, and refresh. Acceptance: one scored answer per question and at most one outstanding question per session; no phantom attempts.
- [x] **AG-021 — Time and timezone semantics.** Implement timezone-aware date boundaries, response-time measurement, and documented active-duration estimates. Acceptance: tests cover local midnight, DST changes, hidden-tab timing behavior, and null timing after an interrupted question.
- [x] **AG-022 — History and session detail.** Implement paginated history, filters, status, per-attempt feedback, and historical replay. Acceptance: user sees all real sessions; library and historical playback never create attempts.
- [x] **AG-023 — Settings persistence.** Save timezone, default length, theme, instrument, and supported preferences. Acceptance: settings survive reload; changes do not modify historical session configs.
- [x] **AG-024 — Error handling and logging.** Add safe error DTOs and meaningful server logs without sensitive internals in browser responses. Acceptance: simulated database/API error is visible and recoverable; confirmed answers never disappear silently.

**Exit gate:** persistence, retries, history, and timezone tests pass against a disposable SQLite database.

### M06 — Activity grids and MVP release (week 6)

**Goal:** deliver the primary product loop with a real GitHub-style dashboard.

- [x] **AG-025 — Activity queries.** Implement daily counts, correct counts, category totals, active days, and streaks. Acceptance: known seeded data produces exact daily and category totals; zero/no-data states are correct.
- [x] **AG-026 — Activity grid component.** Implement Monday-aligned seven-row grids, selected time period, fixed buckets, tooltips/tap, keyboard focus, date details. Acceptance: overall and three category grids align on identical dates; tests cover leap year, boundary weeks, and empty days.
- [x] **AG-027 — Dashboard summaries.** Add KPI cards, recent sessions, quick start, and resume. Acceptance: all metrics use actual data; recent sessions and grid details link to the correct records.
- [ ] **AG-028 — MVP verification.** Run full tests/build, verify clean install, run manual audio test, and write setup instructions. Acceptance: new user can start the app, complete all three exercises, restart the server, and see correct history and grids.

**Exit gate / MVP:** tag locally or prepare release notes for `v0.1.0` only after successful verification. Do not publish without authorization. The user can use the application for real daily practice from this milestone onward.

### M07 — Descriptive learning analytics (week 7)

**Goal:** explain what the user is learning and where errors occur.

- [x] **AG-029 — Analytics service.** Implement date/category/mode/configuration filters, weighted accuracy, volume, median time, replay metrics, and skill accuracy. Acceptance: tests verify denominators, null handling, date bounds, and weighted vs unweighted results.
- [x] **AG-030 — Trend charts.** Implement volume, accuracy, rolling trend, and response-time charts with sample counts. Acceptance: filters affect charts consistently; missing values are gaps, not zeros.
- [x] **AG-031 — Confusion matrix.** Implement counts, row normalization, row totals, compatible configuration filters, and option-exposure warning. Acceptance: hand-calculated test matrix matches displayed values and labels; empty rows are not divided by zero.
- [x] **AG-032 — Skill breakdown.** Add sortable per-target statistics, category drill-down, uncertainty display where appropriate. Acceptance: weakest skills use correct sample counts; low-data states are labeled.

**Exit gate:** statistics match hand-calculated fixtures and can be filtered without misleading comparisons.

### M08 — Comparable assessments and export (week 8)

**Goal:** measure improvement under comparable conditions and make data portable.

- [x] **AG-033 — Assessment protocols.** Add migration, immutable versioned protocols, balanced blueprint generation. Acceptance: tests verify exact target counts and valid roots for each protocol.
- [x] **AG-034 — Assessment UX.** Restrict playback to one completed play, hide feedback and score until completion, handle incomplete runs. Acceptance: ordinary practice behavior is unchanged; assessment mode does not disclose answer keys in intermediate results (return acknowledgment only and restrict session DTO until completion).
- [x] **AG-035 — Assessment trends.** Display comparable scores, time, chance reference, and weekly first-completion rule. Acceptance: protocol versions are not mixed; incomplete assessments are excluded from trend.
- [x] **AG-036 — Data export.** Implement CSV and versioned JSON downloads. Acceptance: exported row counts and fields match fixtures; Unicode and CSV escaping work; download does not alter source data.

**Exit gate:** repeatable assessments run from start to finish and provide a separate progress trend. Exports are verified against database records.

### M09 — Adaptive training (week 9)

**Goal:** choose useful practice targets from compatible historical evidence.

- [x] **AG-037 — Skill context and estimation.** Implement versioned skill keys, Beta posterior mean, uncertainty/sample count, and optional trailing window. Acceptance: known posterior values are correct; incomparable pools/modes remain separate.
- [x] **AG-038 — Weighted scheduler.** Implement exploration/exploitation, weakness/uncertainty weights, injected RNG, and repetition constraint. Acceptance: deterministic tests verify eligibility, distribution behavior, empty-history fallback, and unchanged assessment scheduling.
- [x] **AG-039 — Recommendations.** Add explainable daily recommendation and error-focused practice. Acceptance: a fixture with systematic minor7/dom7 confusion produces a relevant recommendation; insufficient data yields balanced exploration, not a confident diagnosis.
- [x] **AG-040 — Adaptive session integration.** Persist scheduler version and realized targets; display mode in history and statistics. Acceptance: adaptive sessions use the same API, answer persistence, and replay logic as practice.

**Exit gate:** adaptive selection works with real records and can be explained in the UI. No external AI dependency.

### M10 — Progression and mastery (week 10)

**Goal:** show skill development and motivating, transparent milestones.

- [x] **AG-041 — Mastery states.** Implement the rules in section 10 with explicit compatible context and model version. Acceptance: boundary tests cover 0, 19, 20, 39, and 40 attempts; a failing recent-window condition prevents Mastered.
- [x] **AG-042 — Mastery dashboard.** Show skill state, evidence, uncertainty, and practice link. Acceptance: label insufficient evidence; do not label a skill Mastered from a few successful guesses.
- [x] **AG-043 — Internal grade rules.** Define versioned Foundations/Recognition/Fluency criteria and show progress toward each. Acceptance: all requirements reference implemented skills/protocols; user can still select any exercise; grades are labeled internal.
- [x] **AG-044 — Chord arpeggios.** Add upward/downward/mixed arpeggio modes and comparable skill contexts. Acceptance: audio pattern tests and UI tests cover new modes; harmonic-only assessment protocols remain unchanged.

**Exit gate:** user can inspect mastery evidence and practice any skill. No unimplemented grade requirement is presented as achievable.

### M11 — Audio quality, accessibility, and performance (week 11)

**Goal:** make the application pleasant, accessible, and robust across devices.

- [ ] **AG-045 — Audio quality review.** Improve synth envelope, normalization, gain, timing, and cancellation; test mobile and desktop. Acceptance: no audible overlap/clicks/clipping in recorded manual test cases; volume changes are predictable.
- [x] **AG-046 — Optional sampled instrument.** Add piano samples only if redistribution license, attribution, and loading behavior are verified. Acceptance: instrument is available offline from the app assets; failure falls back to synth. If licensing or quality is unresolved, document deferral; do not block release.
- [x] **AG-047 — Accessibility and responsive UI.** Review keyboard shortcuts, focus, contrast, mobile layouts, chart alternatives, and reduced motion. Acceptance: essential user flows work with keyboard and touch; automated accessibility checks plus manual review documented.
- [x] **AG-048 — Performance benchmark.** Generate 100,000 synthetic attempts in a separate test DB, measure representative activity/statistics queries, inspect query plans. Acceptance: report machine, dataset, query times, and any target misses. Add indexes/aggregates only if evidence supports them.
- [x] **AG-049 — Reference library polish.** Complete labels, explanations, filters, audio examples, and settings. Acceptance: every implemented structure has a correct explanation and playback; no scored attempts from library usage.

**Exit gate:** manual audio/browser matrix and performance results are recorded; critical accessibility and reliability defects fixed or explicitly reported.

### M12 — Deployment and v1.0 release candidate (week 12)

**Goal:** produce a reproducible, durable release that is safe to use privately.

- [x] **AG-050 — Node/Docker deployment.** Configure adapter-node, multi-stage build if appropriate, non-root runtime where feasible, persistent data volume, environment validation, and documented local bind. Acceptance: fresh container initializes/migrates DB; restart preserves data; local default bind is not publicly exposed.
- [x] **AG-051 — Backup and restore.** Document and implement safe SQLite backup procedure (driver backup API or stopped application; do not copy only a live WAL database file). Acceptance: restore a test backup into a fresh environment and compare session/attempt counts and sample records.
- [x] **AG-052 — Release regression.** Run CI-equivalent checks, browser tests, migrations on fresh and prior schema fixtures, and manual training workflows. Acceptance: report actual results, including any unavailable browser/device tests.
- [ ] **AG-053 — Documentation and license.** Complete README with screenshots of actual application, install/run/build/backup/restore, security scope, architecture, roadmap, and known limitations. Select MIT license if maintainer approves; verify asset licenses separately. Acceptance: a second environment can follow setup without undocumented steps.
- [x] **AG-054 — Release candidate.** Prepare changelog and v1.0.0 release notes; review unresolved issues and acceptance gates. Acceptance: all must-have requirements pass or release remains a candidate; no external publication without approval.

**Exit gate / v1.0:** stable private deployment, data survives restart and verified backup/restore, all required features work, and tests and limitations are documented.

---

## 13. Testing strategy and release gates

### 13.1 Unit tests

Test pure logic exhaustively where the domain is finite:

- Every interval, scale, and chord formula; aliases and identifiers.
- MIDI conversion and boundaries; feasible root selection; descending and octave patterns.
- Audio timing and valid event structure; no accidental pitch changes on replay.
- Configuration validation, option membership, deterministic generators, target distribution, and versioned presets.
- Accuracy denominators, rolling windows, median, null data, streaks, timezone boundaries, DST, confusion matrices, and mastery thresholds.
- Assessment blueprint and weekly result selection; scheduler weights and reproducibility.

Do not use randomness without a fixed seed in tests. Statistical distribution tests need stable, documented tolerances, not exact outcomes from a random source.

### 13.2 Database and API integration tests

Create a temporary SQLite database per test suite or isolated test case, run actual migrations, and exercise server services/routes. Test create → next → answer → finish, duplicate answer submission, conflicting answer submission, repeated next, concurrent requests, invalid config, invalid session, lifecycle transitions, reload, and aggregate queries. Verify that transaction failures roll back all writes. Test upgrades from at least one earlier schema fixture before release.

### 13.3 Browser tests

Use Playwright with a fake/injected audio adapter for deterministic workflow tests. Also run browser tests with the real audio adapter where the environment permits audio unlock. Critical flows:

| ID | Scenario | Expected result |
|---|---|---|
| E2E-01 | Fresh install opens Home | Empty grids, clear Start action |
| E2E-02 | Complete interval session | Correct number of attempts and summary |
| E2E-03 | Complete scale session | Correct category and results |
| E2E-04 | Complete chord session | Correct category and results |
| E2E-05 | Refresh mid-session | Same outstanding question or last result; no duplicate |
| E2E-06 | Double-click answer / retry after failure | One attempt; accurate feedback |
| E2E-07 | Finish early | Correct status and partial results |
| E2E-08 | View date and category grids | Accurate counts and day details |
| E2E-09 | Filter statistics | Matches seeded values, no misleading empty state |
| E2E-10 | Complete assessment | No early feedback; comparable completed score |
| E2E-11 | Start adaptive practice | Eligible target and explainable mode |
| E2E-12 | Export data | Correct downloadable content |
| E2E-13 | Keyboard navigation and mobile viewport | Essential controls usable without mouse |
| E2E-14 | Settings and server restart | Preferences and attempts survive |

Audio quality is a manual gate: record browser/OS/device, successful unlock, melodic/harmonic playback, replay, stop, volume, and perceived artifacts. Do not claim that a headless test proves sound quality.

### 13.4 Standard project commands

Provide the following scripts in `package.json` or document equivalent commands. Verify the actual scripts rather than assuming scaffolding created them.

```bash
npm ci
npm run dev
npm run check
npm run lint
npm run format:check
npm run test:unit
npm run test:integration
npm run test:e2e
npm run db:migrate
npm run build
```

Provide a `test` or `verify` script that runs the standard non-destructive checks. Document browser installation prerequisites and test database configuration. Never use the production data path in tests.

### 13.5 Definition of done

An issue is complete only if the behavior works, relevant unit/integration/browser tests exist and pass, error/empty states are handled, TypeScript checks pass, and the documentation/progress record is updated. A milestone also requires a working production build and completion of its exit gate. For a test that cannot run, report the exact limitation rather than treating it as passed.

---

## 14. Delivery and operational instructions

### 14.1 Local development

Use the current official Svelte CLI and installed package documentation. Example initial setup (verify options at implementation time):

```bash
npx sv create auralgrid
cd auralgrid
npm install
```

Choose a minimal SvelteKit app, TypeScript, and Svelte 5. Add Tailwind, Drizzle, Vitest, and Playwright using the supported CLI add-ons or manual configuration. Install Tone.js, Tonal if used, and Zod. Use a compatible SQLite driver and Drizzle adapter; do not combine multiple database drivers without reason. If the repository already exists, initialize in place without nesting another repository.

Recommended `.env.example` fields:

```dotenv
DATABASE_PATH=./data/auralgrid.sqlite
DEFAULT_TIMEZONE=Europe/Rome
```

The timezone is a proposed initial value, not a hard-coded global setting. Store the actual configured timezone in the user profile. Configure Node runtime host/port and allowed origin as required by the deployment. Bind local development/private production to loopback by default; Docker may listen on all container interfaces internally but should publish to host loopback unless explicitly configured otherwise.

### 14.2 Deployment topology

```mermaid
flowchart LR
    B[Desktop or mobile browser] --> N[SvelteKit Node process]
    N --> V[(Persistent SQLite data directory)]
    V --> BK[Verified backups]
```

Use one application instance with a persistent SQLite volume. Do not deploy the initial SQLite design to an ephemeral serverless filesystem. Do not share a SQLite WAL database among independent containers over an unsupported network filesystem. If requirements change to high-concurrency public SaaS, evaluate PostgreSQL and authentication in a separate ADR.

Run migrations before starting the application, using one controlled process. On migration failure, fail startup with a clear message; do not delete the database. Back up before schema changes. Document how to locate the database, create a consistent backup, restore while the app is stopped, and verify data after restoration.

### 14.3 Git and release management

- Repository: `auralgrid`.
- Suggested description: An open-source ear-training laboratory with configurable musical exercises, adaptive practice and detailed learning analytics.
- Suggested topics: `ear-training`, `music-theory`, `sveltekit`, `svelte5`, `typescript`, `web-audio`, `learning-analytics`, `sqlite`.
- Suggested license: MIT for application code, subject to maintainer approval; audio assets may have different licenses.
- Use small logical changes and conventional commit messages where helpful. Suggested branches: `feat/ag-013-interval-generator`, `fix/ag-020-idempotency`.
- Use milestone IDs and issue IDs from this document in the progress log or GitHub issues. Do not create remote issues or push without instruction.
- MVP: `v0.1.0`. Analytics/adaptation may use intermediate minor versions. Stable private release: `v1.0.0`.

Progress log template:

```markdown
## YYYY-MM-DD — M03 / AG-013

- Status: complete / in progress / blocked
- Changes:
- Tests executed and actual results:
- Decisions or deviations:
- Known limitations:
- Next issue:
```

---

## 15. Post-v1 roadmap

| Release | Proposed capabilities |
|---|---|
| v1.1 | Chord inversions, extended chords, voicing exercises, improved instrument timbres |
| v1.2 | Scale degrees, tonal context, functional ear training, cadence recognition |
| v1.3 | Harmonic progressions and Roman numerals; controlled key and voice-leading generation. **Partly brought forward** by the maintainer (ADR 0017): diatonic progression recognition with voice-led block chords is implemented; assessments, grades, sevenths, and functional exercises remain here |
| v1.4 | Melody and bass-line recognition/transcription; piano keyboard and bass fretboard input |
| v1.5 | Pitch discrimination, microtonal differences, microphone input, pitch detection |
| v1.6 | MIDI keyboard input, rhythm recognition/reproduction |
| v2.0 | Validated adaptive curriculum, spaced repetition, calibrated difficulty, optional multi-user support |

Prioritize future work from real usage data and musical learning needs. Do not add these features during MVP unless the maintainer explicitly revises the scope.

---

## 16. Open decisions and risks

The specification makes these proposed decisions so implementation can begin. Record any changes in ADRs.

| Decision / risk | Current assumption | When to revisit |
|---|---|---|
| Hosting and auth | Private single-user Node app, no public exposure | Before sharing over an untrusted network |
| Database | SQLite with persistent storage | If concurrent multi-user needs exceed its deployment model |
| Naming | AuralGrid / `auralgrid` | Before public branding; check repository, domain, and trademark availability |
| License | MIT proposed for code | Before publishing; verify all third-party assets independently |
| Audio samples | Synth first, optional licensed piano | After MVP; verify sample quality and redistribution rights |
| Exercise validity | Equal temperament, root-position chords, explicit scale aliases | Before adding inversions, alternative tuning, or transcription |
| Timing | Client-reported active response latency; null for interrupted timing | Before using timing in any formal assessment |
| Mastery | Simple context-specific estimates and unvalidated thresholds | After sufficient comparable observations |
| Difficulty | Preset/configuration-based, not calibrated item difficulty | After baseline assessment and training data are available |
| Calendar | Profile timezone and Monday week start | If users need custom week starts or multiple timezones |
| Schedule | 12 part-time weeks | Re-estimate after the first working vertical slice |

No existing repository or runtime was inspected when preparing this roadmap. Package compatibility, audio quality, implementation effort, and performance have not yet been verified. All interface diagrams are conceptual. No code has been implemented and no tests have been run as part of this specification. Treat the issue acceptance criteria as work to perform, not completed results.

---

## 17. First implementation request

When handing this specification to Claude, use the following instruction:

> Read the complete AuralGrid roadmap. Treat it as the source of truth for the product and architecture. Inspect the repository and implement milestone M01 only, following the working protocol in section 0. Do not implement future milestones yet. Run the required checks, record the actual results, update `docs/PROGRESS.md`, and report the next issue. If a proposed dependency or command is incompatible with the installed versions, verify the current official documentation, select a compatible approach, and document the deviation. Do not publish or push changes without my approval.

For subsequent sessions: “Read `docs/ROADMAP.md` and `docs/PROGRESS.md`, inspect Git status and existing code, then implement the next incomplete issue or milestone. Verify its acceptance criteria and update the progress log.”
