/**
 * Mastery overview and grades (AG-041 – AG-043) from real records in a temporary database.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { contextKey } from '#lib/core/adaptive/skills.js';
import { presetContext } from '#lib/core/adaptive/grades.js';
import { createAssessmentService } from '#lib/server/services/assessments.js';
import { createProgressService } from '#lib/server/services/progress.js';
import { createScenario, uuid, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
afterEach(() => handle?.cleanup());

const NOW = Date.parse('2026-11-28T12:00:00Z');
const at = (day: number, minute: number) =>
	new Date(Date.parse('2026-11-01T09:00:00Z') + day * 86_400_000 + minute * 60_000).toISOString();

function setup() {
	const scenario = createScenario();
	handle = scenario.handle;
	const assessments = createAssessmentService({ db: handle.db, now: () => NOW });
	const progress = createProgressService({ db: handle.db, assessments, now: () => NOW });
	return { ...scenario, progress };
}

describe('progress overview (AG-041, AG-042)', () => {
	it('computes states per context from compatible answers, oldest first', () => {
		const { practise, progress, userId } = setup();
		// Basic intervals: 10 sessions × 25 answers (balanced blocks: 50 per target), all correct
		// except P8, which is always answered wrongly.
		for (let day = 0; day < 10; day++) {
			practise(
				'basic-intervals',
				at(day, 0),
				Array.from({ length: 25 }, (_, i) => ({
					at: at(day, i + 1),
					answer: (target: string, options: string[]) =>
						target === 'P8' ? options.find((o) => o !== 'P8')! : target
				}))
			);
		}
		const overview = progress.overview(userId, 'Europe/Rome');
		const basic = overview.contexts.find(
			(c) => c.key === contextKey(presetContext('basic-intervals'))
		)!;
		expect(basic.label).toBe('Basic intervals');
		expect(basic.attempts).toBe(250);
		const byTarget = new Map(basic.skills.map((s) => [s.estimate.target, s]));
		expect(byTarget.get('P8')!.state).toBe('developing');
		expect(byTarget.get('P8')!.estimate.attempts).toBe(50);
		expect(byTarget.get('m3')!.state).toBe('mastered');
		expect(basic.skills.map((s) => s.estimate.target)).toEqual(['m3', 'M3', 'P4', 'P5', 'P8']);
		expect(basic.practiceConfig).toMatchObject({ mode: 'adaptive', questionCount: 20 });

		// Preset contexts referenced by grades are listed even without answers, as unassessed.
		const triads = overview.contexts.find((c) => c.label === 'Triads')!;
		expect(triads.attempts).toBe(0);
		expect(triads.skills.every((s) => s.state === 'unassessed')).toBe(true);

		const foundations = overview.grades.find((g) => g.grade.id === 'foundations')!;
		expect(foundations.requirements[0]).toMatchObject({ met: false, done: 4, total: 5 });
		expect(foundations.achieved).toBe(false);
	});

	it('uses the latest weekly assessment result for grade requirements', () => {
		const { training, progress, userId } = setup();
		const run = training.createAssessment(userId, {
			requestId: uuid(700),
			protocolId: 'interval-foundation-v1'
		}).session.id;
		for (let i = 0; i < 20; i++) {
			const next = training.nextQuestion(userId, run);
			if (next.status !== 'question') throw new Error('expected a question');
			const target = handle.sqlite
				.prepare('select target_id as t from questions where id = ?')
				.get(next.question.id) as { t: string };
			const option = next.question.options.find((o) => (o.id === target.t) === i < 16)!;
			training.submitAnswer(userId, run, {
				questionId: next.question.id,
				selectedAnswer: option.id,
				responseTimeMs: 1000,
				replayCount: 0
			});
		}
		const foundations = progress
			.overview(userId, 'Europe/Rome')
			.grades.find((g) => g.grade.id === 'foundations')!;
		expect(foundations.requirements[3]).toMatchObject({ met: true });
		expect(foundations.requirements[3].text).toMatch(/now 80%/);
		// Assessment answers never count toward practice skill states.
		const basic = progress
			.overview(userId, 'Europe/Rome')
			.contexts.find((c) => c.label === 'Basic intervals')!;
		expect(basic.attempts).toBe(0);
	});
});
