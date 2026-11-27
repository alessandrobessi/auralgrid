import { describe, expect, it } from 'vitest';
import { PreviewPlayer } from '#lib/audio/preview-player.svelte.js';
import { AudioUnlockError, PlaybackCancelledError, type AudioEngine } from '#lib/audio/types.js';
import { intervalPattern } from '#lib/core/music/patterns.js';

const pattern = intervalPattern(60, 3, 'ascending');
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Engine whose playbacks are settled manually by the test. */
function controllableEngine() {
	const plays: { resolve: () => void; reject: (e: unknown) => void; signal?: AbortSignal }[] = [];
	const volumes: number[] = [];
	let stops = 0;
	const engine: AudioEngine = {
		unlock: () => Promise.resolve(),
		play: (_pattern, signal) =>
			new Promise<void>((resolve, reject) => {
				plays.push({ resolve, reject, signal });
				signal?.addEventListener('abort', () => reject(new PlaybackCancelledError()));
			}),
		stop: () => {
			stops++;
		},
		setVolume: (v) => volumes.push(v),
		dispose: () => {}
	};
	return {
		engine,
		plays,
		volumes,
		get stops() {
			return stops;
		}
	};
}

describe('PreviewPlayer', () => {
	it('moves through loading → playing → idle and applies the volume to the engine', async () => {
		const fake = controllableEngine();
		const player = new PreviewPlayer(() => Promise.resolve(fake.engine));
		const done = player.play(pattern, 'Minor third');
		expect(player.status).toBe('loading');
		expect(player.current).toBe('Minor third');
		await tick();
		expect(player.status).toBe('playing');
		expect(fake.volumes).toEqual([0.6]);

		fake.plays[0].resolve();
		await done;
		expect(player.status).toBe('idle');
		expect(player.current).toBeNull();
	});

	it('a second play supersedes the first without reporting an error', async () => {
		const fake = controllableEngine();
		const player = new PreviewPlayer(() => Promise.resolve(fake.engine));
		const first = player.play(pattern, 'First');
		await tick();
		const second = player.play(pattern, 'Second');
		await first;
		await tick();
		expect(fake.plays[0].signal?.aborted).toBe(true);
		expect(player.status).toBe('playing');
		expect(player.current).toBe('Second');
		expect(player.error).toBeNull();
		fake.plays[1].resolve();
		await second;
		expect(player.status).toBe('idle');
	});

	it('stop() aborts playback and returns to idle', async () => {
		const fake = controllableEngine();
		const player = new PreviewPlayer(() => Promise.resolve(fake.engine));
		const done = player.play(pattern, 'Chord');
		await tick();
		player.stop();
		await done;
		expect(fake.stops).toBe(1);
		expect(player.status).toBe('idle');
		expect(player.error).toBeNull();
	});

	it('shows a recoverable error when audio cannot be unlocked, and retry plays again', async () => {
		const fake = controllableEngine();
		const player = new PreviewPlayer(() => Promise.resolve(fake.engine));
		const done = player.play(pattern, 'Scale');
		await tick();
		fake.plays[0].reject(new AudioUnlockError('blocked'));
		await done;
		expect(player.status).toBe('error');
		expect(player.error).toMatch(/did not allow audio/);

		const retried = player.retry();
		await tick();
		expect(player.status).toBe('playing');
		expect(player.error).toBeNull();
		fake.plays[1].resolve();
		await retried;
		expect(player.status).toBe('idle');
	});

	it('reports an engine loading failure and loads again on retry', async () => {
		const fake = controllableEngine();
		let attempts = 0;
		const player = new PreviewPlayer(() =>
			++attempts === 1 ? Promise.reject(new Error('chunk failed')) : Promise.resolve(fake.engine)
		);
		await player.play(pattern, 'Scale');
		expect(player.status).toBe('error');
		expect(player.error).toMatch(/could not be loaded/);

		const retried = player.retry();
		await tick();
		fake.plays[0].resolve();
		await retried;
		expect(player.status).toBe('idle');
		expect(attempts).toBe(2);
	});

	it('clamps and forwards volume changes', async () => {
		const fake = controllableEngine();
		const player = new PreviewPlayer(() => Promise.resolve(fake.engine));
		player.preload();
		await tick();
		player.setVolume(1.5);
		expect(player.volume).toBe(1);
		expect(fake.volumes).toEqual([0.6, 1]);
	});
});
