# ADR 0004 — Browser-only audio engine behind an interface

- Status: Accepted (implementation in M02 / AG-008)
- Date: 2026-11-27
- Roadmap references: §2.2, §5

## Context

Audio synthesis needs the Web Audio API, which exists only in browsers and must be unlocked by a
user gesture. Server-side rendering and unit tests run in Node, where audio libraries either fail
or produce side effects. Training workflows must be testable without audible output.

## Decision

- Audio is produced only in the browser by an `AudioEngine` interface
  (`unlock`, `play(pattern, signal)`, `stop`, `setVolume`, `dispose`) implemented with Tone.js.
- Tone.js is loaded with a client-only dynamic import; it is never imported by server code, pure
  core modules, or during SSR.
- The engine consumes a declarative `AudioPattern` (MIDI notes with start/duration/velocity)
  produced by pure code; it does not decide what to play.
- A fake engine implementing the same interface is used in unit and Playwright workflow tests.
- One audio context and synth are reused across questions; outstanding events are cancelled on stop
  and resources disposed on teardown. Note onsets are scheduled on audio-context time.

## Consequences

- Automated tests verify scheduling calls and state transitions, not audible quality; audio quality
  is a recorded manual gate.
- A sampled instrument can be added later behind the same interface (with verified licensing).
