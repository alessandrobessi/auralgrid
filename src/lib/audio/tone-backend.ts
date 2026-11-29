/**
 * Tone.js audio backend (browser only).
 *
 * Never import this module statically from shared or server code: load it through
 * `loadBrowserAudioEngine` (`./browser.ts`), which imports it dynamically on the client.
 *
 * Signal chain: PolySynth → voice bus (Gain) → master (Gain, user volume) → Limiter → output.
 *
 * Cancellation (ADR 0006): Tone's PolySynth defers notes scheduled beyond its look-ahead with an
 * internal timer that cannot be cancelled, and releasing voices does not remove attacks that have
 * not started yet. `cancelAll` therefore fades the current voice bus out, disposes that synth
 * (Tone skips deferred events of disposed synths), and creates a fresh synth. One synth is reused
 * for all normal plays and replays; only an interrupted playback replaces it.
 */

import * as Tone from 'tone';
import { midiToFrequency } from '#lib/core/music/midi.js';
import type { AudioPattern } from '#lib/core/music/patterns.js';
import { DEFAULT_VOLUME, type AudioBackend, type AudioBackendState } from './types.js';

const ENVELOPE = { attack: 0.01, decay: 0.15, sustain: 0.6, release: 0.07 } as const;
/** Synth level in dB; leaves headroom for four-note chords before the limiter. */
const SYNTH_VOLUME_DB = -6;
const LIMITER_THRESHOLD_DB = -1;
const CANCEL_FADE_SEC = 0.015;
const CANCEL_DISPOSE_DELAY_MS = 100;

interface Voice {
	synth: Tone.PolySynth;
	bus: Tone.Gain;
}

/** Perceptual volume curve: 0..1 slider value to linear gain. */
export function volumeToGain(volume: number): number {
	return volume * volume;
}

export class ToneAudioBackend implements AudioBackend {
	readonly releaseTailSec = ENVELOPE.release + 0.05;

	readonly #limiter: Tone.Limiter;
	readonly #master: Tone.Gain;
	#voice: Voice;
	#disposed = false;

	constructor(volume = DEFAULT_VOLUME) {
		this.#limiter = new Tone.Limiter(LIMITER_THRESHOLD_DB).toDestination();
		this.#master = new Tone.Gain(volumeToGain(volume)).connect(this.#limiter);
		this.#voice = this.#createVoice();
	}

	get state(): AudioBackendState {
		return Tone.getContext().state;
	}

	resume(): Promise<void> {
		return Tone.start();
	}

	currentTime(): number {
		return Tone.getContext().currentTime;
	}

	scheduleNotes(
		midiNotes: readonly number[],
		atSec: number,
		durationSec: number,
		velocity: number
	) {
		const frequencies = midiNotes.map((note) => midiToFrequency(note));
		// Keep simultaneous notes at a similar overall loudness to single notes.
		const perNoteVelocity = velocity / Math.sqrt(midiNotes.length);
		this.#voice.synth.triggerAttackRelease(frequencies, durationSec, atSec, perNoteVelocity);
	}

	cancelAll(): void {
		if (this.#disposed) return;
		const old = this.#voice;
		old.bus.gain.rampTo(0, CANCEL_FADE_SEC, Tone.getContext().currentTime);
		setTimeout(() => {
			old.synth.dispose();
			old.bus.dispose();
		}, CANCEL_DISPOSE_DELAY_MS);
		this.#voice = this.#createVoice();
	}

	setVolume(value: number): void {
		this.#master.gain.rampTo(volumeToGain(value), 0.05);
	}

	dispose(): void {
		if (this.#disposed) return;
		this.#disposed = true;
		this.#voice.synth.dispose();
		this.#voice.bus.dispose();
		this.#master.dispose();
		this.#limiter.dispose();
	}

	#createVoice(): Voice {
		const bus = new Tone.Gain(1).connect(this.#master);
		const synth = new Tone.PolySynth(Tone.Synth, {
			oscillator: { type: 'triangle' },
			envelope: ENVELOPE
		}).connect(bus);
		synth.maxPolyphony = 32;
		synth.volume.value = SYNTH_VOLUME_DB;
		return { synth, bus };
	}
}

/** Silence before the first note of an offline render. */
export const RENDER_OFFSET_SEC = 0.05;

/**
 * Renders a pattern offline through exactly the same chain as live playback (synth, voice bus,
 * master volume, limiter), for the audio check (AG-045, ADR 0015). Mono, at the context's rate.
 */
export async function renderPatternOffline(
	pattern: AudioPattern,
	volume = DEFAULT_VOLUME
): Promise<{ samples: Float32Array; sampleRate: number }> {
	const duration = RENDER_OFFSET_SEC + pattern.durationMs / 1000 + ENVELOPE.release + 0.4;
	const buffer = await Tone.Offline(
		() => {
			const backend = new ToneAudioBackend(volume);
			for (const event of pattern.events) {
				backend.scheduleNotes(
					event.midiNotes,
					RENDER_OFFSET_SEC + event.startMs / 1000,
					event.durationMs / 1000,
					event.velocity
				);
			}
		},
		duration,
		1
	);
	return { samples: buffer.getChannelData(0), sampleRate: buffer.sampleRate };
}
