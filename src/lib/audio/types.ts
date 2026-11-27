/**
 * Audio engine contracts (roadmap §5.1, ADR 0004, ADR 0006).
 *
 * `AudioEngine` is what UI and training code use. `AudioBackend` is the thin, replaceable layer
 * that talks to an actual audio implementation (Tone.js in the browser, a fake in tests).
 */

import type { AudioPattern } from '#lib/core/music/patterns.js';

export interface AudioEngine {
	/** Starts/resumes the audio context. Call from a user gesture. Rejects with `AudioUnlockError`. */
	unlock(): Promise<void>;
	/**
	 * Plays a pattern, stopping any playback in progress first (never overlaps).
	 *
	 * Resolves when the pattern and its release tail have finished. Rejects with
	 * `PlaybackCancelledError` if stopped, superseded by another `play`, or aborted via `signal`;
	 * with `AudioUnlockError` if audio cannot start; with `AudioStalledError` if the audio clock
	 * stops advancing; with `RangeError` for an invalid pattern; and
	 * with `AudioEngineDisposedError` after `dispose`.
	 */
	play(pattern: AudioPattern, signal?: AbortSignal): Promise<void>;
	/** Silences and cancels the current playback, if any. Safe to call at any time. */
	stop(): void;
	/** Master volume, 0..1 (clamped). */
	setVolume(value: number): void;
	/** Stops playback and releases audio resources. The engine cannot be used afterwards. */
	dispose(): void;
}

export type AudioBackendState = 'suspended' | 'running' | 'closed' | 'interrupted';

export interface AudioBackend {
	readonly state: AudioBackendState;
	/** Seconds a note keeps sounding after its scheduled end (envelope release). */
	readonly releaseTailSec: number;
	resume(): Promise<void>;
	/** Audio-clock time in seconds. Note onsets are scheduled on this clock. */
	currentTime(): number;
	scheduleNotes(
		midiNotes: readonly number[],
		atSec: number,
		durationSec: number,
		velocity: number
	): void;
	/** Silences sounding notes and cancels every scheduled note. */
	cancelAll(): void;
	setVolume(value: number): void;
	dispose(): void;
}

export const DEFAULT_VOLUME = 0.6;

export class PlaybackCancelledError extends Error {
	override readonly name = 'PlaybackCancelledError';
	constructor(message = 'Playback was cancelled') {
		super(message);
	}
}

export class AudioUnlockError extends Error {
	override readonly name = 'AudioUnlockError';
}

/** The audio clock stopped advancing during playback (no output device or an OS interruption). */
export class AudioStalledError extends Error {
	override readonly name = 'AudioStalledError';
	constructor() {
		super('Audio output is not running');
	}
}

export class AudioEngineDisposedError extends Error {
	override readonly name = 'AudioEngineDisposedError';
	constructor() {
		super('The audio engine has been disposed');
	}
}

export function isPlaybackCancelled(error: unknown): error is PlaybackCancelledError {
	return error instanceof PlaybackCancelledError;
}
