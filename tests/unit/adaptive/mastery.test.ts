/**
 * Mastery states (AG-041) and internal grades (AG-043).
 */

import { describe, expect, it } from 'vitest';
import {
	evaluateGrades,
	GRADE_RULES,
	presetContext,
	UNAVAILABLE_GRADES,
	validateGrades,
	type GradeInputs
} from '#lib/core/adaptive/grades.js';
import { masteryOf, masteryRank, type MasteryState } from '#lib/core/adaptive/mastery.js';
import { contextKey } from '#lib/core/adaptive/skills.js';

const answers = (correct: number, wrong: number, wrongFirst = true) =>
	wrongFirst
		? [...Array<boolean>(wrong).fill(false), ...Array<boolean>(correct).fill(true)]
		: [...Array<boolean>(correct).fill(true), ...Array<boolean>(wrong).fill(false)];

describe('mastery states (AG-041)', () => {
	it('cover the 0 / 19 / 20 / 39 / 40 attempt boundaries', () => {
		expect(masteryOf('x', []).state).toBe('unassessed');
		expect(masteryOf('x', answers(1, 0)).state).toBe('exploring');
		// 19 perfect answers are still too few to judge.
		expect(masteryOf('x', answers(19, 0)).state).toBe('exploring');
		// 20 answers: judged; perfect → proficient (not mastered before 40).
		expect(masteryOf('x', answers(20, 0)).state).toBe('proficient');
		expect(masteryOf('x', answers(14, 6)).state).toBe('developing'); // 15/22 = 68%
		expect(masteryOf('x', answers(16, 4)).state).toBe('proficient'); // 17/22 = 77%
		expect(masteryOf('x', answers(39, 0)).state).toBe('proficient');
		expect(masteryOf('x', answers(40, 0)).state).toBe('mastered');
		// 40 answers, estimate 37/42 = 88% < 90% → proficient.
		expect(masteryOf('x', answers(36, 4)).state).toBe('proficient');
		// 40 answers, estimate 38/42 = 90.5% and recent 20/20 → mastered.
		expect(masteryOf('x', answers(37, 3)).state).toBe('mastered');
	});

	it('withhold Mastered when the latest 20 answers fall below 80%', () => {
		// 80 answers, 75 correct (estimate 76/82 = 92.7%), but only 15 of the latest 20 correct.
		const outcomes = [...answers(60, 0), ...answers(15, 5, false)];
		const result = masteryOf('x', outcomes);
		expect(result.estimate.mean).toBeGreaterThanOrEqual(0.9);
		expect(result.recent).toEqual({ correct: 15, attempts: 20 });
		expect(result.state).toBe('proficient');
		expect(result.next).toMatch(/80% on the latest 20 \(now 15\)/);
		// The same answers with the mistakes long ago → mastered.
		expect(masteryOf('x', [...answers(15, 5), ...answers(60, 0)]).state).toBe('mastered');
	});

	it('explain the state with its evidence and the next step', () => {
		expect(masteryOf('x', answers(3, 2))).toMatchObject({
			because: 'Only 5 answers so far: not enough to judge.',
			next: '15 more answers before a first judgement.',
			rulesVersion: 'mastery-1',
			modelVersion: 'beta-1-1@1'
		});
		expect(masteryOf('x', answers(14, 6)).because).toBe('14 of 20 correct, estimated 68%.');
		expect(masteryOf('x', answers(40, 0)).next).toBeNull();
		const states: MasteryState[] = [
			'unassessed',
			'exploring',
			'developing',
			'proficient',
			'mastered'
		];
		expect(states.map(masteryRank)).toEqual([0, 1, 2, 3, 4]);
	});

	it('never call a few lucky guesses Mastered', () => {
		for (let n = 1; n < 40; n++) expect(masteryOf('x', answers(n, 0)).state).not.toBe('mastered');
	});
});

describe('internal grades (AG-043)', () => {
	it('reference only implemented presets and protocols', () => {
		expect(validateGrades()).toEqual([]);
		expect(GRADE_RULES.grades.map((g) => g.name)).toEqual([
			'Foundations',
			'Recognition',
			'Fluency'
		]);
		expect(
			validateGrades([
				{
					id: 'x',
					name: 'X',
					description: '',
					requirements: [
						{ kind: 'skills', presetId: 'nope', minState: 'proficient' },
						{ kind: 'assessment', protocolId: 'nope-v1', minAccuracy: 0.5 }
					]
				}
			])
		).toEqual(['x: unknown preset nope', 'x: unknown protocol nope-v1']);
		expect(UNAVAILABLE_GRADES).toContain('Harmony');
	});

	it('show progress toward each requirement', () => {
		const basic = presetContext('basic-intervals');
		const scales = presetContext('major-vs-minor-scales');
		const chords = presetContext('major-vs-minor-chords');
		const all = (context: typeof basic, state: MasteryState) =>
			new Map(context.pool.map((t) => [t, state] as const));
		const inputs: GradeInputs = {
			states: new Map([
				[contextKey(basic), new Map([...all(basic, 'proficient'), ['P8', 'developing' as const]])],
				[contextKey(scales), all(scales, 'mastered')],
				[contextKey(chords), all(chords, 'proficient')]
			]),
			assessments: new Map([['interval-foundation-v1', 0.75]])
		};
		const name = (id: string) => id;
		const [foundations, recognition] = evaluateGrades(inputs, name, name);
		expect(foundations).toMatchObject({ achieved: false, met: 3, total: 4 });
		expect(foundations.requirements[0]).toMatchObject({ met: false, done: 4, total: 5 });
		expect(foundations.requirements[0].text).toBe(
			'basic-intervals: every answer Proficient or better (4 of 5)'
		);
		expect(foundations.requirements[3]).toMatchObject({ met: true });
		expect(recognition.requirements[3].text).toMatch(/not taken yet/);

		const fixed: GradeInputs = {
			...inputs,
			states: new Map([...inputs.states, [contextKey(basic), all(basic, 'proficient')]])
		};
		expect(evaluateGrades(fixed, name, name)[0].achieved).toBe(true);
	});
});
