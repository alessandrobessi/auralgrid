import { describe, expect, it } from 'vitest';
import { createAudioEngine } from '#lib/audio/engine.js';
import { FakeAudioBackend } from '#lib/audio/fake-backend.js';
import {
	AudioEngineDisposedError,
	AudioStalledError,
	AudioUnlockError,
	PlaybackCancelledError,
	isPlaybackCancelled
} from '#lib/audio/types.js';
import { chordPattern, intervalPattern, scalePattern } from '#lib/core/music/patterns.js';

/** Manually driven timers: callbacks run only when the test calls `runDue`. */
function manualTimers() {
	let pending = new Map<number, () => void>();
	let next = 0;
	return {
		setTimer: (callback: () => void) => {
			const id = ++next;
			pending.set(id, callback);
			return id;
		},
		clearTimer: (handle: unknown) => {
			pending.delete(handle as number);
		},
		runDue() {
			const callbacks = [...pending.values()];
			pending = new Map();
			callbacks.forEach((callback) => callback());
		},
		get count() {
			return pending.size;
		}
	};
}

function setup(options: ConstructorParameters<typeof FakeAudioBackend>[0] = {}) {
	const backend = new FakeAudioBackend({ initialState: 'running', ...options });
	const timers = manualTimers();
	const wall = { ms: 0 };
	const engine = createAudioEngine(backend, {
		startDelayMs: 50,
		setTimer: timers.setTimer,
		clearTimer: timers.clearTimer,
		now: () => wall.ms,
		stallTimeoutMs: 2000
	});
	return { backend, timers, engine, wall };
}

/** Lets promise continuations run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const minorThird = intervalPattern(60, 3, 'ascending', { tempoBpm: 100 });

describe('scheduling', () => {
	it('schedules every event on the audio clock relative to a start offset', async () => {
		const { backend, engine } = setup();
		backend.time = 10;
		void engine.play(minorThird).catch(() => {});
		await tick();
		expect(
			backend.scheduled.map(({ midiNotes, atSec, durationSec, velocity }) => [
				midiNotes,
				atSec,
				durationSec,
				velocity
			])
		).toEqual([
			[[60], 10.05, 0.54, 0.8],
			[[63], 10.65, 0.54, 0.8]
		]);
	});

	it('schedules chords as one simultaneous event', async () => {
		const { backend, engine } = setup();
		void engine.play(chordPattern(60, [0, 3, 7, 10])).catch(() => {});
		await tick();
		expect(backend.scheduled).toHaveLength(1);
		expect(backend.scheduled[0].midiNotes).toEqual([60, 63, 67, 70]);
	});

	it('replays an identical pattern identically', async () => {
		const { backend, engine, timers } = setup();
		const first = engine.play(minorThird);
		await tick();
		backend.advance(5);
		timers.runDue();
		await first;
		const firstRun = [...backend.scheduled];

		backend.time = 0;
		backend.scheduled.length = 0;
		const second = engine.play(minorThird);
		await tick();
		backend.advance(5);
		timers.runDue();
		await second;
		expect(backend.scheduled).toEqual(firstRun);
	});

	it('rejects invalid patterns without scheduling anything', async () => {
		const { backend, engine } = setup();
		await expect(
			engine.play({ instrument: 'synth', events: [], durationMs: 0 })
		).rejects.toBeInstanceOf(RangeError);
		expect(backend.scheduled).toHaveLength(0);
	});
});

describe('completion', () => {
	it('resolves only after the pattern and release tail have elapsed on the audio clock', async () => {
		const { backend, engine, timers } = setup({ releaseTailSec: 0.4 });
		let done = false;
		const playing = engine.play(minorThird).then(() => (done = true));
		await tick();

		// Pattern ends at 0.05 + 1.14 s; plus 0.4 s tail = 1.59 s.
		backend.advance(1.0);
		timers.runDue();
		await tick();
		expect(done).toBe(false);

		// A timer firing early (e.g. while the context was suspended) does not complete playback.
		backend.advance(0.5);
		timers.runDue();
		await tick();
		expect(done).toBe(false);

		backend.advance(0.1);
		timers.runDue();
		await playing;
		expect(done).toBe(true);
		expect(timers.count).toBe(0);
	});
});

describe('stalled audio clock', () => {
	it('fails with AudioStalledError when the audio clock does not advance', async () => {
		const { backend, engine, timers, wall } = setup();
		const playing = engine.play(minorThird);
		await tick();
		wall.ms += 1000;
		timers.runDue();
		await tick();
		wall.ms += 1000;
		timers.runDue();
		await expect(playing).rejects.toBeInstanceOf(AudioStalledError);
		expect(backend.cancelCalls).toBe(1);
		expect(backend.live).toHaveLength(0);
		expect(timers.count).toBe(0);
	});

	it('does not fail while the audio clock keeps advancing, even slowly', async () => {
		const { backend, engine, timers, wall } = setup({ releaseTailSec: 0.4 });
		const playing = engine.play(minorThird);
		await tick();
		for (let i = 0; i < 16; i++) {
			wall.ms += 1500;
			backend.advance(0.1);
			timers.runDue();
			await tick();
		}
		await expect(playing).resolves.toBeUndefined();
	});

	it('polls at least every 250 ms so a stall is noticed promptly', async () => {
		const delays: number[] = [];
		const backend = new FakeAudioBackend({ initialState: 'running' });
		const engine = createAudioEngine(backend, {
			setTimer: (_callback, ms) => delays.push(ms),
			clearTimer: () => {}
		});
		void engine.play(scalePattern(60, [0, 2, 4, 5, 7, 9, 11], 'ascending')).catch(() => {});
		await tick();
		expect(delays).toEqual([250]);
		engine.stop();
	});
});

describe('cancellation', () => {
	it('stop() rejects the active playback and cancels its scheduled notes', async () => {
		const { backend, engine, timers } = setup();
		const playing = engine.play(scalePattern(60, [0, 2, 4, 5, 7, 9, 11], 'ascending'));
		await tick();
		expect(backend.live).toHaveLength(8);

		engine.stop();
		await expect(playing).rejects.toBeInstanceOf(PlaybackCancelledError);
		expect(backend.cancelCalls).toBe(1);
		expect(backend.live).toHaveLength(0);
		expect(timers.count).toBe(0);
	});

	it('a new play cancels the previous one, so playbacks never overlap', async () => {
		const { backend, engine, timers } = setup();
		const first = engine.play(scalePattern(60, [0, 2, 4, 5, 7, 9, 11], 'ascending'));
		await tick();
		const second = engine.play(minorThird);
		await expect(first).rejects.toSatisfy(isPlaybackCancelled);
		await tick();

		expect(backend.live.map((n) => n.midiNotes)).toEqual([[60], [63]]);
		backend.advance(5);
		timers.runDue();
		await expect(second).resolves.toBeUndefined();
	});

	it('aborting the signal cancels playback', async () => {
		const { backend, engine } = setup();
		const controller = new AbortController();
		const playing = engine.play(minorThird, controller.signal);
		await tick();
		controller.abort();
		await expect(playing).rejects.toBeInstanceOf(PlaybackCancelledError);
		expect(backend.live).toHaveLength(0);
	});

	it('an already-aborted signal rejects without scheduling', async () => {
		const { backend, engine } = setup();
		const controller = new AbortController();
		controller.abort();
		await expect(engine.play(minorThird, controller.signal)).rejects.toBeInstanceOf(
			PlaybackCancelledError
		);
		expect(backend.scheduled).toHaveLength(0);
	});

	it('stop() with nothing playing is a no-op, and stopping twice is safe', async () => {
		const { backend, engine, timers } = setup();
		engine.stop();
		expect(backend.cancelCalls).toBe(0);

		const playing = engine.play(minorThird);
		await tick();
		backend.advance(5);
		timers.runDue();
		await playing;
		engine.stop();
		engine.stop();
		expect(backend.cancelCalls).toBe(0);
	});

	it('cancelling during unlock schedules nothing', async () => {
		const { backend, engine } = setup({ initialState: 'suspended' });
		const playing = engine.play(minorThird);
		engine.stop();
		await expect(playing).rejects.toBeInstanceOf(PlaybackCancelledError);
		await tick();
		expect(backend.scheduled).toHaveLength(0);
	});
});

describe('unlock', () => {
	it('resumes a suspended backend synchronously within play (user gesture)', () => {
		const { backend, engine } = setup({ initialState: 'suspended' });
		void engine.play(minorThird).catch(() => {});
		expect(backend.resumeCalls).toBe(1);
	});

	it('does not resume a running backend', async () => {
		const { backend, engine } = setup();
		await engine.unlock();
		expect(backend.resumeCalls).toBe(0);
	});

	it('reports an unlock error when the context stays suspended, and can retry', async () => {
		const { backend, engine } = setup({ initialState: 'suspended', stateAfterResume: 'suspended' });
		await expect(engine.unlock()).rejects.toBeInstanceOf(AudioUnlockError);
		await expect(engine.play(minorThird)).rejects.toBeInstanceOf(AudioUnlockError);
		expect(backend.scheduled).toHaveLength(0);
		expect(backend.resumeCalls).toBe(2);
	});

	it('fails with AudioUnlockError when resume() never settles', async () => {
		const { backend, engine, timers } = setup({ initialState: 'suspended', resumeHangs: true });
		const playing = engine.play(minorThird);
		await tick();
		timers.runDue();
		const error = await playing.catch((e: unknown) => e);
		expect(error).toBeInstanceOf(AudioUnlockError);
		expect(((error as Error).cause as Error).message).toMatch(/did not settle/);
		expect(backend.scheduled).toHaveLength(0);
	});

	it('wraps a browser resume failure in AudioUnlockError', async () => {
		const cause = new Error('NotAllowedError');
		const { engine } = setup({ initialState: 'suspended', resumeError: cause });
		const error = await engine.unlock().catch((e: unknown) => e);
		expect(error).toBeInstanceOf(AudioUnlockError);
		expect((error as Error).cause).toBe(cause);
	});
});

describe('volume and disposal', () => {
	it('clamps volume to 0..1 and rejects non-numbers', () => {
		const { backend, engine } = setup();
		engine.setVolume(0.5);
		expect(backend.volume).toBe(0.5);
		engine.setVolume(3);
		expect(backend.volume).toBe(1);
		engine.setVolume(-1);
		expect(backend.volume).toBe(0);
		expect(() => engine.setVolume(Number.NaN)).toThrow(RangeError);
	});

	it('dispose() stops playback, releases the backend, and refuses further use', async () => {
		const { backend, engine } = setup();
		const playing = engine.play(minorThird);
		await tick();
		engine.dispose();
		await expect(playing).rejects.toBeInstanceOf(PlaybackCancelledError);
		expect(backend.disposed).toBe(true);
		await expect(engine.play(minorThird)).rejects.toBeInstanceOf(AudioEngineDisposedError);
		await expect(engine.unlock()).rejects.toBeInstanceOf(AudioEngineDisposedError);
		engine.dispose();
		engine.setVolume(0.2);
		expect(backend.volume).toBeNull();
	});
});
