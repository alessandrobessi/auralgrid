/**
 * Client-only access to the shared audio engine.
 *
 * Tone.js is loaded with a dynamic import that only exists in the client build (`browser` from
 * `$app/env` is a build-time constant), so server rendering never loads or initializes Web Audio.
 * One engine (one audio context and synth) is shared by the whole page session.
 */

import { browser } from '$app/env';
import { createAudioEngine } from './engine.js';
import type { AudioEngine } from './types.js';

let pending: Promise<AudioEngine> | undefined;

export function loadBrowserAudioEngine(): Promise<AudioEngine> {
	if (!browser) {
		return Promise.reject(new Error('The audio engine is only available in the browser'));
	}
	pending ??= import('./tone-backend.js').then(({ ToneAudioBackend }) =>
		createAudioEngine(new ToneAudioBackend())
	);
	// Allow a later retry if loading failed (e.g. a network error fetching the chunk).
	pending.catch(() => {
		pending = undefined;
	});
	return pending;
}
