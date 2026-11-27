/**
 * Reactive controller for previewing patterns (library and developer harness).
 *
 * Wraps an `AudioEngine` with UI state. It never records anything: previews are not attempts.
 */

import type { AudioPattern } from '#lib/core/music/patterns.js';
import {
	AudioStalledError,
	AudioUnlockError,
	DEFAULT_VOLUME,
	isPlaybackCancelled,
	type AudioEngine
} from './types.js';

export type PreviewStatus = 'idle' | 'loading' | 'playing' | 'error';

export class PreviewPlayer {
	status = $state<PreviewStatus>('idle');
	/** Label of the pattern being loaded or played. */
	current = $state<string | null>(null);
	error = $state<string | null>(null);
	volume = $state(DEFAULT_VOLUME);

	readonly #load: () => Promise<AudioEngine>;
	#engine: AudioEngine | undefined;
	#controller: AbortController | undefined;
	#last: { pattern: AudioPattern; label: string } | undefined;

	constructor(load: () => Promise<AudioEngine>) {
		this.#load = load;
	}

	/** Starts loading the engine ahead of the first click, so playback can start in the gesture. */
	preload(): void {
		if (this.#engine) return;
		this.#load().then(
			(engine) => this.#adopt(engine),
			() => {
				/* Reported on the next play attempt. */
			}
		);
	}

	async play(pattern: AudioPattern, label: string): Promise<void> {
		this.#controller?.abort();
		const controller = new AbortController();
		this.#controller = controller;
		this.#last = { pattern, label };
		this.error = null;
		this.current = label;

		let engine = this.#engine;
		if (!engine) {
			this.status = 'loading';
			try {
				engine = this.#adopt(await this.#load());
			} catch {
				if (this.#controller === controller) {
					this.#fail('The audio engine could not be loaded. Check your connection and retry.');
				}
				return;
			}
			if (controller.signal.aborted) return;
		}

		this.status = 'playing';
		try {
			await engine.play(pattern, controller.signal);
			if (this.#controller === controller) this.#reset();
		} catch (error) {
			if (isPlaybackCancelled(error) || this.#controller !== controller) return;
			this.#fail(
				error instanceof AudioUnlockError
					? 'Your browser did not allow audio to start. Select Retry to try again.'
					: error instanceof AudioStalledError
						? 'Audio output is not running. Check your sound device, then select Retry.'
						: 'Playback failed. Select Retry to try again.'
			);
		}
	}

	/** Replays the last requested pattern (after an error). */
	retry(): Promise<void> {
		return this.#last ? this.play(this.#last.pattern, this.#last.label) : Promise.resolve();
	}

	stop(): void {
		this.#controller?.abort();
		this.#controller = undefined;
		this.#engine?.stop();
		this.#reset();
	}

	setVolume(value: number): void {
		this.volume = Math.min(1, Math.max(0, value));
		this.#engine?.setVolume(this.volume);
	}

	#adopt(engine: AudioEngine): AudioEngine {
		if (!this.#engine) {
			this.#engine = engine;
			engine.setVolume(this.volume);
		}
		return this.#engine;
	}

	#reset(): void {
		this.status = 'idle';
		this.current = null;
	}

	#fail(message: string): void {
		this.status = 'error';
		this.error = message;
	}
}
