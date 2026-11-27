# ADR 0006 — Audio engine lifecycle and cancellation

- Status: Accepted
- Date: 2026-11-27
- Roadmap references: §5, AG-007, AG-008
- Builds on: ADR 0004

## Context

The audio engine must play declarative patterns with onsets on the audio clock, never overlap
playbacks, cancel promptly on stop/navigation, reuse one audio context and synth, and be testable
without sound.

The installed Tone.js 15.1.22 has two relevant behaviours, verified in its source
(`instrument/PolySynth.js`, `component/envelope/Envelope.js`):

1. `PolySynth` defers notes scheduled beyond its look-ahead with an internal `context.setTimeout`
   that has no cancellation handle.
2. `releaseAll()` / `triggerRelease()` only act on envelopes that are already above zero, so they
   do not remove attacks that have been scheduled but have not started.

So stopping a pattern by releasing voices would let not-yet-started notes play anyway.

## Decision

- **Two layers.** `createAudioEngine(backend)` (`src/lib/audio/engine.ts`) owns the lifecycle:
  pattern validation, unlock, a single active playback, cancellation (stop, superseding `play`,
  `AbortSignal`), completion, volume, and disposal. An `AudioBackend` is the thin layer that
  touches real audio: `ToneAudioBackend` in the browser, `FakeAudioBackend` in tests.
- **Scheduling.** All events of a pattern are scheduled up front at
  `currentTime + 50 ms + event.startMs` on the audio clock. Timers only detect completion, and
  completion is confirmed against the audio clock (pattern end + release tail), so a suspended
  context never ends playback early.
- **Cancellation.** `cancelAll()` fades the current voice bus to zero over 15 ms, disposes that
  `PolySynth` and bus after 100 ms (Tone skips deferred events of a disposed synth), and creates a
  fresh synth on the same master chain. Normal plays and replays reuse one synth. Only an
  interrupted playback replaces it. The audio context is never recreated.
- **Unlock.** `play()` calls `resume()` synchronously before any `await`, so a call from a click
  handler keeps the browser's user-gesture permission. A context that stays suspended produces
  `AudioUnlockError`, which the UI shows with a Retry action.
- **Loudness.** Signal chain: PolySynth (triangle oscillator, short attack/release envelope, −10 dB)
  → voice bus → master gain (volume² curve, default volume 0.6) → limiter at −1 dB → output.
  Per-note velocity is divided by √(number of simultaneous notes).
- **Client-only loading.** `loadBrowserAudioEngine()` (`src/lib/audio/browser.ts`) imports the Tone
  backend dynamically behind `browser` from `$app/env`, a build-time constant in SvelteKit 3
  (`$app/environment` is deprecated). The server build may still emit the client chunk as an
  unreferenced file. A Playwright check asserts that no server module loads it or imports `tone`.
- **Dependency.** `tone@15.1.22` (MIT), pinned exactly (`latest` dist-tag on 2026-11-27; the `next`
  15.5.x prereleases were not used). It has no install scripts.

## Consequences

- Lifecycle behaviour is unit-tested deterministically against the fake backend. Browser tests use
  the real Tone backend to verify unlock and state transitions in Chromium, Firefox, and WebKit, but
  cannot certify audible quality. That remains a manual gate.
- Rapid stop/start cycles create and dispose synths; this is expected to be cheap but should be
  reviewed in the M11 audio-quality pass (AG-045), together with envelope and gain tuning.
