/**
 * Backend-agnostic audio engine: playback lifecycle, cancellation, and completion.
 *
 * - At most one playback is active; a new `play` cancels the previous one first.
 * - Note onsets are scheduled on the backend's audio clock. Timers are only used to detect
 *   completion, and completion is confirmed against the audio clock (a suspended context does
 *   not finish early).
 * - The backend is resumed synchronously inside `play`/`unlock`, so a call made from a user
 *   gesture handler keeps the gesture's audio permission.
 */

import { assertValidPattern, type AudioPattern } from '#lib/core/music/patterns.js';
import {
	AudioEngineDisposedError,
	AudioUnlockError,
	PlaybackCancelledError,
	type AudioBackend,
	type AudioBackendState,
	type AudioEngine
} from './types.js';

export interface EngineOptions {
	/** Delay between `play` and the first onset, giving the scheduler headroom. Default 50 ms. */
	startDelayMs?: number;
	setTimer?: (callback: () => void, ms: number) => unknown;
	clearTimer?: (handle: unknown) => void;
}

function toError(error: unknown): Error {
	return error instanceof Error ? error : new Error('Audio playback failed', { cause: error });
}

interface ActivePlayback {
	cancel(): void;
}

export function createAudioEngine(backend: AudioBackend, options: EngineOptions = {}): AudioEngine {
	const startDelaySec = (options.startDelayMs ?? 50) / 1000;
	const setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
	const clearTimer =
		options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));

	// Read through a function: the state changes asynchronously, so it must not be narrowed.
	const stateOf = (): AudioBackendState => backend.state;
	let active: ActivePlayback | null = null;
	let disposed = false;

	async function unlock(): Promise<void> {
		if (disposed) throw new AudioEngineDisposedError();
		if (stateOf() === 'running') return;
		try {
			await backend.resume();
		} catch (cause) {
			throw new AudioUnlockError('Audio could not be started by the browser', { cause });
		}
		const state = stateOf();
		if (state !== 'running') {
			throw new AudioUnlockError(`Audio is still ${state} after an unlock attempt`);
		}
	}

	function stop(): void {
		active?.cancel();
	}

	function play(pattern: AudioPattern, signal?: AbortSignal): Promise<void> {
		if (disposed) return Promise.reject(new AudioEngineDisposedError());
		try {
			assertValidPattern(pattern);
		} catch (error) {
			return Promise.reject(toError(error));
		}
		if (signal?.aborted) return Promise.reject(new PlaybackCancelledError());

		stop();
		// Started synchronously so that the caller's user gesture still applies.
		const unlocking = stateOf() === 'running' ? null : unlock();

		return new Promise<void>((resolve, reject) => {
			let settled = false;
			let timer: unknown = undefined;

			const settle = (error?: unknown) => {
				if (settled) return;
				settled = true;
				if (timer !== undefined) clearTimer(timer);
				signal?.removeEventListener('abort', onAbort);
				if (active === playback) active = null;
				if (error === undefined) resolve();
				else reject(toError(error));
			};

			const playback: ActivePlayback = {
				cancel() {
					if (settled) return;
					backend.cancelAll();
					settle(new PlaybackCancelledError());
				}
			};
			const onAbort = () => playback.cancel();

			active = playback;
			signal?.addEventListener('abort', onAbort, { once: true });

			const start = () => {
				if (settled) return;
				const origin = backend.currentTime() + startDelaySec;
				for (const event of pattern.events) {
					backend.scheduleNotes(
						event.midiNotes,
						origin + event.startMs / 1000,
						event.durationMs / 1000,
						event.velocity
					);
				}
				const end = origin + pattern.durationMs / 1000 + backend.releaseTailSec;
				const checkCompletion = () => {
					if (settled) return;
					const remainingSec = end - backend.currentTime();
					if (remainingSec <= 0) settle();
					else timer = setTimer(checkCompletion, Math.ceil(remainingSec * 1000) + 5);
				};
				checkCompletion();
			};

			if (unlocking) unlocking.then(start, settle);
			else start();
		});
	}

	return {
		unlock,
		play,
		stop,
		setVolume(value: number) {
			if (disposed) return;
			if (!Number.isFinite(value)) throw new RangeError(`Volume must be a number, got ${value}`);
			backend.setVolume(Math.min(1, Math.max(0, value)));
		},
		dispose() {
			if (disposed) return;
			stop();
			disposed = true;
			backend.dispose();
		}
	};
}
