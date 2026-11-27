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
	AudioStalledError,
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
	/** Monotonic wall clock in ms, used only to detect a stalled audio clock. */
	now?: () => number;
	/**
	 * Wall-clock time without any audio-clock progress after which playback fails with
	 * `AudioStalledError` (no output device, OS audio interruption). Default 2000 ms.
	 */
	stallTimeoutMs?: number;
	/** Maximum wait for the backend to resume before failing with `AudioUnlockError`. Default 3000 ms. */
	unlockTimeoutMs?: number;
}

/** Completion is polled at least this often, so a stall is noticed promptly. */
const MAX_POLL_MS = 250;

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
	const now = options.now ?? (() => performance.now());
	const stallTimeoutMs = options.stallTimeoutMs ?? 2000;
	const unlockTimeoutMs = options.unlockTimeoutMs ?? 3000;

	// Read through a function: the state changes asynchronously, so it must not be narrowed.
	const stateOf = (): AudioBackendState => backend.state;
	let active: ActivePlayback | null = null;
	let disposed = false;

	async function unlock(): Promise<void> {
		if (disposed) throw new AudioEngineDisposedError();
		if (stateOf() === 'running') return;
		let timeout: unknown = undefined;
		try {
			// Some browsers never settle `resume()` when no audio device is available.
			await Promise.race([
				backend.resume(),
				new Promise<never>((_, reject) => {
					timeout = setTimer(
						() => reject(new Error(`resume() did not settle within ${unlockTimeoutMs} ms`)),
						unlockTimeoutMs
					);
				})
			]);
		} catch (cause) {
			throw new AudioUnlockError('Audio could not be started by the browser', { cause });
		} finally {
			if (timeout !== undefined) clearTimer(timeout);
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
				let lastAudioTime = backend.currentTime();
				let lastProgressAt = now();
				const checkCompletion = () => {
					if (settled) return;
					const audioTime = backend.currentTime();
					if (audioTime > lastAudioTime) {
						lastAudioTime = audioTime;
						lastProgressAt = now();
					} else if (now() - lastProgressAt >= stallTimeoutMs) {
						backend.cancelAll();
						settle(new AudioStalledError());
						return;
					}
					const remainingSec = end - audioTime;
					if (remainingSec <= 0) settle();
					else {
						const waitMs = Math.min(Math.ceil(remainingSec * 1000) + 5, MAX_POLL_MS);
						timer = setTimer(checkCompletion, waitMs);
					}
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
