import { describe, expect, it } from 'vitest';
import { INTERVALS, INTERVAL_IDS, getInterval, type IntervalId } from '#lib/core/music/catalog.js';
import { validatePattern } from '#lib/core/music/patterns.js';
import { seededRng } from '#lib/core/random.js';
import { PLAYABLE_MAX_MIDI, PLAYABLE_MIN_MIDI } from '#lib/core/exercises/common.js';
import { intervalExercise, intervalPlaybacksFor } from '#lib/core/exercises/interval.js';
import { selectBalancedTarget } from '#lib/core/exercises/scheduler.js';
import type { IntervalConfig } from '#lib/core/exercises/types.js';
import { presetConfig } from './fixtures.js';

const base = presetConfig('all-simple-intervals') as IntervalConfig;

describe('interval generation', () => {
	it('generates a valid question for every target, playback, and seed', () => {
		const settings = ['ascending', 'descending', 'harmonic', 'mixed'] as const;
		for (const playback of settings) {
			const pool = INTERVAL_IDS.filter((id) => !(playback === 'harmonic' && id === 'P1'));
			const config: IntervalConfig = { ...base, playback, answerPool: [...pool] };
			expect(intervalExercise.validate(config)).toEqual([]);
			for (const target of pool) {
				for (let seed = 0; seed < 40; seed++) {
					const q = intervalExercise.generate(config, { target, rng: seededRng(seed) });
					const { semitones } = getInterval(target);

					expect(q.target).toBe(target);
					expect(q.options.map((o) => o.id)).toContain(target);
					expect(q.options.map((o) => o.id)).toEqual(pool);
					expect(validatePattern(q.audio)).toEqual([]);
					expect(intervalPlaybacksFor(playback, semitones)).toContain(q.actualPlayback);
					expect(q.rootMidi).toBeGreaterThanOrEqual(config.rootMinMidi);
					expect(q.rootMidi).toBeLessThanOrEqual(config.rootMaxMidi);

					const notes = q.audio.events.flatMap((e) => e.midiNotes);
					expect(notes[0]).toBe(q.rootMidi);
					expect(Math.abs(notes.at(-1)! - q.rootMidi)).toBe(semitones);
					for (const note of notes) {
						expect(note).toBeGreaterThanOrEqual(PLAYABLE_MIN_MIDI);
						expect(note).toBeLessThanOrEqual(PLAYABLE_MAX_MIDI);
					}
					if (q.actualPlayback === 'descending') expect(notes.at(-1)).toBe(q.rootMidi - semitones);
					if (q.actualPlayback === 'harmonic') expect(q.audio.events).toHaveLength(1);
				}
			}
		}
	});

	it('never plays unison harmonically in mixed mode', () => {
		const config: IntervalConfig = { ...base, answerPool: ['P1', 'P5'] };
		for (let seed = 0; seed < 200; seed++) {
			const q = intervalExercise.generate(config, { target: 'P1', rng: seededRng(seed) });
			expect(q.actualPlayback).not.toBe('harmonic');
		}
	});

	it('uses every playback in mixed mode and every eligible root over many seeds', () => {
		const playbacks = new Set<string>();
		const roots = new Set<number>();
		for (let seed = 0; seed < 500; seed++) {
			const q = intervalExercise.generate(base, { target: 'P5', rng: seededRng(seed) });
			playbacks.add(q.actualPlayback);
			roots.add(q.rootMidi);
		}
		expect([...playbacks].sort()).toEqual(['ascending', 'descending', 'harmonic']);
		expect(roots.size).toBe(base.rootMaxMidi - base.rootMinMidi + 1);
	});

	it('respects range boundaries: only roots whose whole pattern fits are used', () => {
		const config: IntervalConfig = {
			...base,
			playback: 'ascending',
			answerPool: ['P8', 'm2'],
			rootMinMidi: 90,
			rootMaxMidi: 100
		};
		expect(intervalExercise.validate(config)).toEqual([]);
		for (let seed = 0; seed < 100; seed++) {
			const q = intervalExercise.generate(config, { target: 'P8', rng: seededRng(seed) });
			expect(q.rootMidi).toBeLessThanOrEqual(PLAYABLE_MAX_MIDI - 12);
		}
		const descendingLow: IntervalConfig = {
			...config,
			playback: 'descending',
			rootMinMidi: 21,
			rootMaxMidi: 40
		};
		for (let seed = 0; seed < 100; seed++) {
			const q = intervalExercise.generate(descendingLow, { target: 'P8', rng: seededRng(seed) });
			expect(q.rootMidi).toBeGreaterThanOrEqual(PLAYABLE_MIN_MIDI + 12);
		}
	});

	it('uses the fixed root when configured', () => {
		const config: IntervalConfig = { ...base, rootMode: 'fixed', fixedRootMidi: 62 };
		for (let seed = 0; seed < 20; seed++) {
			expect(
				intervalExercise.generate(config, { target: 'M3', rng: seededRng(seed) }).rootMidi
			).toBe(62);
		}
	});

	it('is deterministic for a given seed and never discloses the target in the prompt', () => {
		const a = intervalExercise.generate(base, { target: 'm6', rng: seededRng(7) });
		const b = intervalExercise.generate(base, { target: 'm6', rng: seededRng(7) });
		expect(a).toEqual(b);
		for (const interval of INTERVALS) expect(a.prompt).not.toContain(interval.name);
	});

	it('rejects targets outside the pool', () => {
		const config = presetConfig('basic-intervals') as IntervalConfig;
		expect(() => intervalExercise.generate(config, { target: 'TT', rng: seededRng(1) })).toThrow();
	});

	it('explains each interval', () => {
		expect(intervalExercise.explain('m3')).toMatch(/^Minor third: 3 semitones\./);
		expect(intervalExercise.explain('m2')).toMatch(/1 semitone\./);
	});
});

describe('balanced scheduler', () => {
	const pool = ['m3', 'M3', 'P4', 'P5', 'P8'] as IntervalId[];

	it('issues each target exactly once per block', () => {
		const rng = seededRng(42);
		const issued: string[] = [];
		for (let i = 0; i < 50; i++) issued.push(selectBalancedTarget(pool, issued, rng));
		for (let block = 0; block < 10; block++) {
			expect([...issued.slice(block * 5, block * 5 + 5)].sort()).toEqual([...pool].sort());
		}
	});

	it('avoids repeating the previous target across block boundaries', () => {
		for (let seed = 0; seed < 100; seed++) {
			const rng = seededRng(seed);
			const issued: string[] = [];
			for (let i = 0; i < 30; i++) issued.push(selectBalancedTarget(pool, issued, rng));
			for (let i = 1; i < issued.length; i++) expect(issued[i]).not.toBe(issued[i - 1]);
		}
	});

	it('derives state from history, so it is restart-safe and deterministic', () => {
		const history = ['m3', 'P5'];
		const a = selectBalancedTarget(pool, history, seededRng(3));
		const b = selectBalancedTarget(pool, history, seededRng(3));
		expect(a).toBe(b);
		expect(history).not.toContain(a);
	});

	it('works with a two-option pool', () => {
		const rng = seededRng(1);
		const issued: string[] = [];
		for (let i = 0; i < 10; i++) issued.push(selectBalancedTarget(['maj', 'min'], issued, rng));
		expect(issued.filter((t) => t === 'maj')).toHaveLength(5);
	});
});
