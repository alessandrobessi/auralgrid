# ADR 0015 — Audio quality checks, accessibility checks, and performance benchmark

- Status: Accepted
- Date: 2026-11-29
- Roadmap references: §5.2, §11, §13.3, M11 (AG-045–AG-049)

## Context

M11 asks for audio without clicks, clipping, or overlap; for accessible and responsive pages; and
for measured performance with 100 000 attempts. Only a listener can judge sound, and only a person
can fully review accessibility. Both still have objective parts that regressions can break
silently, and those parts should be tested.

## Decision

- **Audio check** (`src/lib/audio/audio-check.ts`, page `/library/audio-check`).
  - **Method:** a fixed set of 11 cases is rendered offline (`Tone.Offline`) through the same
    chain as playback: synth, voice bus, master volume, limiter.
  - **Cases:** low, high, and fast notes, intervals, chords, arpeggios, chord loudness, and the
    volume curve.
  - **Measurements** (`analysis.ts`, unit-tested on synthetic signals):
    - peak level at full volume (≤ −0.5 dBFS: no clipping);
    - click score (largest second difference relative to the peak, ≤ 0.6);
    - level at the end (≤ −60 dBFS: no stuck notes);
    - level of a sequential note when the next one starts (≤ −18 dB relative to its sustain);
    - a four-note chord against a single note (within 3 dB);
    - the volume slider against its documented `gain = value²` curve (within 0.5 dB).
  - The browser suite runs the check in Chromium, Firefox, WebKit, and phone Chromium. The page
    also offers Listen buttons and the manual checklist (§13.3).
- **Envelope and level** (`tone-backend.ts`), changed because of measurements:
  - The release went from 0.35 s to 0.07 s. With 0.35 s, a sequential note was only 10 dB down
    when the next began at 100 BPM (5 dB at 240 BPM). Now it is −44 dB at 100 BPM and −19.5 dB
    at 240 BPM.
  - The synth level went from −10 to −6 dB: full-volume peaks had 8–12 dB of unused headroom.
    Chords now peak at −4.7 dBFS at full volume. Per-note velocity scaling keeps chords within
    0.1 dB of single notes, and the limiter stays as a safety net.
  - Stored question patterns are unchanged: only the sound of playback changes.
- **Sampled piano (AG-046): deferred.** No sample set with verified redistribution terms, an
  offline footprint, and a quality review is available. The `piano` instrument stays rejected by
  validation, and the synth remains the only instrument. The roadmap allows this deferral without
  blocking the release.
- **Accessibility checks:** `@axe-core/playwright` 4.14.0 (MPL-2.0, dev-only, pinned to a release
  six weeks old).
  - It runs WCAG 2.1 A/AA rules on every page and on a training question, its feedback, and the
    summary, in light and dark themes, on desktop and phone Chromium.
  - Defects found and fixed:
    - The library chord buttons' accessible names lacked their visible text (WCAG 2.5.3).
    - A link in running text relied on colour alone; links in text are now underlined
      (WCAG 1.4.1).
    - Horizontally scrollable tables and grids were not keyboard-reachable; they are now
      labelled, focusable regions (WCAG 2.1.1).
  - The manual review is recorded in `docs/PROGRESS.md`.
- **Performance benchmark** (`npm run bench`, opt-in Vitest project `perf`).
  - It seeds 100 000 attempts over one year into a temporary database and times the real
    services (30 runs after warm-up). It records the SQLite query plans and writes
    `docs/PERFORMANCE.md` with the machine and dataset.
  - Indexes or aggregates are added only if a target is missed (roadmap §11).
  - **First run:** statistics over 365 days and all time missed the target (p95 986 ms and
    1 059 ms on an Apple M4); every other query met it.
  - **Query plans** showed index use, so the cost was in JavaScript and data transfer, and the
    fixes are code changes, not new indexes:
    - The time series now groups answers by local day in one pass (one `Intl` call per day
      instead of per answer).
    - Each distinct options JSON is parsed once.
    - Session configurations are read once per session instead of once per answer row.
    - Options are fetched only with a category filter, the only case the confusion matrix
      needs them.
  - **After the fixes:** all six target queries pass (statistics p95 under 495 ms; yearly
    activity under 460 ms). The margin is small, so a cached daily aggregate stays the next step
    if real data grows past this size.

## Consequences

- Audio regressions in level, clicks, or overlap fail the browser suite instead of waiting for a
  listener. Subjective quality still needs the manual checklist.
- The shorter release makes chords end more crisply. If listeners find it abrupt, a per-pattern
  release (longer for harmonic chords) can be added and measured with the same check.
- The benchmark is reproducible but machine-dependent. Results are a snapshot, not a guarantee.
