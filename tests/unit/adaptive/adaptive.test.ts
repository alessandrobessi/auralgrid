/**
 * Skill estimation (AG-037), adaptive scheduling (AG-038), and recommendations (AG-039).
 */

import { describe, expect, it } from 'vitest';
import {
	describeRecommendation,
	describeSelection,
	recommend,
	type PracticeContext
} from '#lib/core/adaptive/recommendations.js';
import {
	ADAPTIVE_SCHEDULER,
	adaptiveWeights,
	eligibleTargets,
	selectAdaptiveTarget
} from '#lib/core/adaptive/scheduler.js';
import {
	contextKey,
	contextOf,
	estimateContext,
	posterior,
	skillKey,
	type Observation
} from '#lib/core/adaptive/skills.js';
import { configFromPreset, getPreset } from '#lib/core/exercises/presets.js';
import { structureLabel, structureOrder } from '#lib/core/exercises/describe.js';
import { seededRng } from '#lib/core/random.js';

const preset = (id: string) => configFromPreset(getPreset(id)!);

describe('skill estimates (AG-037)', () => {
	it('match known Beta(1, 1) posterior values', () => {
		// Roadmap example: 18 correct, 2 incorrect → 19/22.
		const example = posterior('m3', 18, 20);
		expect(example).toMatchObject({ alpha: 19, beta: 3, mean: 19 / 22 });
		expect(example.sd).toBeCloseTo(Math.sqrt((19 * 3) / (22 * 22 * 23)), 12);
		expect(posterior('m3', 0, 0)).toMatchObject({ mean: 0.5, alpha: 1, beta: 1 });
		expect(posterior('m3', 0, 0).sd).toBeCloseTo(Math.sqrt(1 / 12), 12);
		expect(posterior('m3', 0, 8).mean).toBe(0.1);
		expect(() => posterior('m3', 3, 2)).toThrow(RangeError);
	});

	it('keep incomparable pools, playback settings, and categories apart', () => {
		const basic = contextOf(preset('basic-intervals'));
		const all = contextOf(preset('all-simple-intervals'));
		expect(contextKey(basic)).toBe('interval|ascending|synth|M3+P4+P5+P8+m3');
		expect(contextKey(basic)).not.toBe(contextKey(all));
		expect(
			contextKey(contextOf({ ...preset('basic-intervals'), playback: 'descending' }))
		).not.toBe(contextKey(basic));
		// The pool order does not matter; its content does.
		const reordered = contextOf({
			...preset('basic-intervals'),
			answerPool: ['P8', 'm3', 'M3', 'P5', 'P4']
		});
		expect(contextKey(reordered)).toBe(contextKey(basic));
		expect(skillKey(basic, 'P4')).toBe('v1:interval|ascending|synth|M3+P4+P5+P8+m3:P4');
	});

	it('estimate every pool target, ignore other targets, and count confusions', () => {
		const observations: Observation[] = [
			{ target: 'min7', selected: 'min7', isCorrect: true },
			{ target: 'min7', selected: 'dom7', isCorrect: false },
			{ target: 'min7', selected: 'dom7', isCorrect: false },
			{ target: 'dom7', selected: 'min7', isCorrect: false },
			{ target: 'maj', selected: 'maj', isCorrect: true } // not in the pool
		];
		const evidence = estimateContext(['maj7', 'min7', 'dom7'], observations);
		expect(evidence.attempts).toBe(4);
		expect(evidence.estimates.map((e) => [e.target, e.correct, e.attempts])).toEqual([
			['maj7', 0, 0],
			['min7', 1, 3],
			['dom7', 0, 1]
		]);
		expect(evidence.confusions).toEqual([
			{ target: 'min7', selected: 'dom7', count: 2 },
			{ target: 'dom7', selected: 'min7', count: 1 }
		]);
	});
});

describe('adaptive scheduler (AG-038)', () => {
	const pool = ['a', 'b', 'c', 'd'];
	const estimates = [
		posterior('a', 9, 10),
		posterior('b', 2, 10),
		posterior('c', 5, 10),
		posterior('d', 0, 0)
	];

	it('weights weakness plus uncertainty', () => {
		const weights = adaptiveWeights(estimates);
		expect(weights[0].weakness).toBeCloseTo(1 - 10 / 12, 12);
		expect(weights[1].weakness).toBeCloseTo(1 - 3 / 12, 12);
		expect(weights[3]).toMatchObject({ weakness: 0.5, uncertainty: 1, weight: 1.5 });
		expect(weights[0].uncertainty).toBeCloseTo(1 / Math.sqrt(11), 12);
		// The floor keeps mastered targets in play.
		expect(adaptiveWeights([posterior('x', 1000, 1000)])[0].weakness).toBe(0.05);
	});

	it('only picks pool targets and never three times in a row', () => {
		expect(eligibleTargets(pool, ['a', 'a'])).toEqual(['b', 'c', 'd']);
		expect(eligibleTargets(pool, ['b', 'a'])).toEqual(pool);
		expect(eligibleTargets(['a'], ['a', 'a'])).toEqual(['a']);
		const rng = seededRng(7);
		const issued: string[] = [];
		for (let i = 0; i < 2000; i++) {
			const pick = selectAdaptiveTarget({ pool, estimates, issued, rng }).target;
			expect(pool).toContain(pick);
			issued.push(pick);
		}
		for (let i = 2; i < issued.length; i++) {
			expect(issued[i] === issued[i - 1] && issued[i] === issued[i - 2]).toBe(false);
		}
	});

	it('falls back to balanced blocks without evidence', () => {
		const rng = seededRng(3);
		const issued: string[] = [];
		for (let i = 0; i < 8; i++) {
			const selection = selectAdaptiveTarget({ pool, estimates: [], issued, rng });
			expect(selection.reason).toBe('balanced');
			expect(selection.probability).toBeNull();
			issued.push(selection.target);
		}
		expect(issued.slice(0, 4).sort()).toEqual(pool);
		expect(issued.slice(4).sort()).toEqual(pool);
	});

	it('matches the expected distribution: 25% uniform, 75% weighted', () => {
		const rng = seededRng(11);
		const counts: Record<string, number> = { a: 0, b: 0, c: 0, d: 0 };
		const reasons: Record<string, number> = {};
		const trials = 40_000;
		let lastProbability: Record<string, number> = {};
		for (let i = 0; i < trials; i++) {
			// Empty `issued` so the repetition rule does not change the distribution.
			const selection = selectAdaptiveTarget({ pool, estimates, issued: [], rng });
			counts[selection.target]++;
			reasons[selection.reason] = (reasons[selection.reason] ?? 0) + 1;
			lastProbability = { ...lastProbability, [selection.target]: selection.probability! };
		}
		const weights = adaptiveWeights(estimates);
		const total = weights.reduce((s, w) => s + w.weight, 0);
		for (const [i, target] of pool.entries()) {
			const expected = 0.25 / 4 + 0.75 * (weights[i].weight / total);
			// Tolerance: about 5 standard errors at 40 000 trials.
			expect(counts[target] / trials).toBeCloseTo(expected, 1);
			expect(Math.abs(counts[target] / trials - expected)).toBeLessThan(0.012);
			expect(lastProbability[target]).toBeCloseTo(expected, 12);
		}
		expect(reasons.exploration / trials).toBeGreaterThan(0.24);
		expect(reasons.exploration / trials).toBeLessThan(0.26);
		// The weakest target ('b') is drawn more often than the strongest ('a').
		expect(counts.b).toBeGreaterThan(counts.a * 1.5);
	});

	it('explains weighted picks by their dominant term', () => {
		const strongButNew = [posterior('x', 0, 1), posterior('y', 1, 1)];
		const reasons = new Set<string>();
		const rng = seededRng(5);
		for (let i = 0; i < 200; i++) {
			const s = selectAdaptiveTarget({
				pool: ['x', 'y'],
				estimates: strongButNew,
				issued: [],
				rng,
				settings: { minEvidencePerTarget: 0, explorationRate: 0 }
			});
			reasons.add(`${s.target}:${s.reason}`);
		}
		// x: weakness 2/3 vs uncertainty 0.71 → uncertainty; y: 1/3 vs 0.71 → uncertainty.
		expect([...reasons].sort()).toEqual(['x:uncertainty', 'y:uncertainty']);
		const weak = selectAdaptiveTarget({
			pool: ['x'],
			estimates: [posterior('x', 0, 30)],
			issued: [],
			rng: seededRng(1),
			settings: { explorationRate: 0 }
		});
		expect(weak.reason).toBe('weakness');
		expect(ADAPTIVE_SCHEDULER.version).toBe('adaptive-1');
	});
});

describe('recommendations (AG-039)', () => {
	const seventh = preset('seventh-chords');
	const context = (observations: Observation[], config = seventh): PracticeContext => ({
		context: contextOf(config),
		config,
		evidence: estimateContext(contextOf(config).pool, observations)
	});
	const answers = (target: string, selected: string, n: number): Observation[] =>
		Array.from({ length: n }, () => ({ target, selected, isCorrect: target === selected }));

	it('recognize a systematic minor 7 / dominant 7 confusion', () => {
		const result = recommend(
			[
				context([
					...answers('min7', 'min7', 12),
					...answers('min7', 'dom7', 9),
					...answers('dom7', 'dom7', 15),
					...answers('dom7', 'min7', 3),
					...answers('maj7', 'maj7', 20),
					...answers('half-dim7', 'half-dim7', 18)
				])
			],
			structureOrder
		);
		expect(result).toMatchObject({
			kind: 'confusion',
			target: { target: 'min7', attempts: 21, correct: 12 },
			confusedWith: 'dom7',
			count: 9
		});
		if (result.kind !== 'confusion') throw new Error('expected a confusion');
		expect(result.rate).toBeCloseTo(9 / 21, 12);
		expect(result.config).toMatchObject({
			mode: 'adaptive',
			answerPool: ['min7', 'dom7'],
			questionCount: 20
		});
		expect(result.config.presetId).toBeUndefined();
		const text = describeRecommendation(result, structureLabel);
		expect(text.title).toBe('Minor seventh vs Dominant seventh');
		expect(text.reason).toContain('9 of your 21 recent Minor seventh questions');
	});

	it('recommend the weakest target with enough evidence when nothing is confused', () => {
		const result = recommend(
			[
				context([
					...answers('min7', 'min7', 7),
					...answers('min7', 'dom7', 2),
					...answers('min7', 'maj7', 2),
					...answers('min7', 'half-dim7', 2),
					...answers('dom7', 'dom7', 30)
				])
			],
			structureOrder
		);
		expect(result).toMatchObject({ kind: 'weakness', target: { target: 'min7', attempts: 13 } });
		expect(describeRecommendation(result, structureLabel).reason).toContain('7 of 13 correct');
	});

	it('do not diagnose from too little data', () => {
		const few = recommend(
			[context([...answers('min7', 'dom7', 4), ...answers('dom7', 'min7', 4)])],
			structureOrder
		);
		expect(few).toMatchObject({ kind: 'explore', reason: 'insufficient', attempts: 8 });
		expect(describeRecommendation(few, structureLabel).reason).toMatch(/not enough/);
		expect(recommend([], structureOrder)).toMatchObject({
			kind: 'explore',
			reason: 'no-data',
			config: null
		});
		const strong = recommend([context(answers('maj7', 'maj7', 40))], structureOrder);
		expect(strong).toMatchObject({ kind: 'explore', reason: 'no-weakness' });
	});

	it('explain each adaptive pick', () => {
		expect(
			describeSelection({ reason: 'weakness', mean: 0.62, attempts: 34 }, 'Minor seventh')
		).toBe(
			'Chosen because Minor seventh is one of your weaker answers here (estimated 62% from 34 answers).'
		);
		expect(describeSelection({ reason: 'uncertainty', mean: 0.5, attempts: 2 }, 'X')).toMatch(
			/few answers here so far \(2\)/
		);
		expect(describeSelection({ reason: 'exploration', mean: 0.5, attempts: 2 }, 'X')).toMatch(
			/Random pick/
		);
		expect(describeSelection({ reason: 'balanced', mean: 0.5, attempts: 0 }, 'X')).toMatch(
			/Balanced/
		);
	});
});
