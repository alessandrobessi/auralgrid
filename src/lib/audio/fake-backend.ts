/**
 * In-memory audio backend for tests. Time is advanced manually with `advance`.
 * It records every call so tests can verify scheduling and lifecycle behaviour.
 */

import type { AudioBackend, AudioBackendState } from './types.js';

export interface ScheduledNote {
	midiNotes: number[];
	atSec: number;
	durationSec: number;
	velocity: number;
	/** Increments on every `cancelAll`, so tests can tell which playback a note belonged to. */
	generation: number;
}

export interface FakeBackendOptions {
	initialState?: AudioBackendState;
	/** State reached after `resume`; use 'suspended' to simulate a refused unlock. */
	stateAfterResume?: AudioBackendState;
	resumeError?: Error;
	/** Simulates a browser whose resume() promise never settles. */
	resumeHangs?: boolean;
	releaseTailSec?: number;
}

export class FakeAudioBackend implements AudioBackend {
	state: AudioBackendState;
	readonly releaseTailSec: number;
	time = 0;
	volume: number | null = null;
	generation = 0;
	resumeCalls = 0;
	cancelCalls = 0;
	disposed = false;
	readonly scheduled: ScheduledNote[] = [];

	readonly #stateAfterResume: AudioBackendState;
	readonly #resumeError: Error | undefined;
	readonly #resumeHangs: boolean;

	constructor(options: FakeBackendOptions = {}) {
		this.state = options.initialState ?? 'suspended';
		this.releaseTailSec = options.releaseTailSec ?? 0.4;
		this.#stateAfterResume = options.stateAfterResume ?? 'running';
		this.#resumeError = options.resumeError;
		this.#resumeHangs = options.resumeHangs ?? false;
	}

	resume(): Promise<void> {
		this.resumeCalls++;
		if (this.#resumeHangs) return new Promise(() => {});
		if (this.#resumeError) return Promise.reject(this.#resumeError);
		this.state = this.#stateAfterResume;
		return Promise.resolve();
	}

	currentTime(): number {
		return this.time;
	}

	advance(seconds: number): void {
		this.time += seconds;
	}

	scheduleNotes(
		midiNotes: readonly number[],
		atSec: number,
		durationSec: number,
		velocity: number
	) {
		if (this.disposed) throw new Error('scheduleNotes after dispose');
		this.scheduled.push({
			midiNotes: [...midiNotes],
			atSec,
			durationSec,
			velocity,
			generation: this.generation
		});
	}

	/** Notes of the current (not cancelled) generation. */
	get live(): ScheduledNote[] {
		return this.scheduled.filter((note) => note.generation === this.generation);
	}

	cancelAll(): void {
		this.cancelCalls++;
		this.generation++;
	}

	setVolume(value: number): void {
		this.volume = value;
	}

	dispose(): void {
		this.disposed = true;
	}
}
