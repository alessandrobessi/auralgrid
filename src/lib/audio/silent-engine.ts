/**
 * An `AudioEngine` that makes no sound and finishes each pattern after a short, fixed delay.
 * Used for deterministic browser workflow tests (roadmap §13.3), enabled per browser with
 * `localStorage['auralgrid:audio'] = 'silent'`. It never touches Web Audio.
 */

import { assertValidPattern, type AudioPattern } from '#lib/core/music/patterns.js';
import { PlaybackCancelledError, type AudioEngine } from './types.js';

export const SILENT_AUDIO_STORAGE_KEY = 'auralgrid:audio';
const PLAY_MS = 150;

export function createSilentAudioEngine(): AudioEngine {
	let cancelActive: (() => void) | null = null;
	return {
		unlock: () => Promise.resolve(),
		play(pattern: AudioPattern, signal?: AbortSignal) {
			cancelActive?.();
			assertValidPattern(pattern);
			return new Promise<void>((resolve, reject) => {
				const cancel = () => {
					clearTimeout(timer);
					cancelActive = null;
					reject(new PlaybackCancelledError());
				};
				const timer = setTimeout(() => {
					cancelActive = null;
					signal?.removeEventListener('abort', cancel);
					resolve();
				}, PLAY_MS);
				cancelActive = cancel;
				signal?.addEventListener('abort', cancel, { once: true });
			});
		},
		stop: () => cancelActive?.(),
		setVolume: () => {},
		dispose: () => cancelActive?.()
	};
}
