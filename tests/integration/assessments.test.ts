/**
 * Assessments (AG-033 – AG-035) against a temporary database.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { ASSESSMENT_PROTOCOLS, getProtocol } from '#lib/core/assessments/protocols.js';
import { syncAssessmentProtocols } from '#lib/server/db/connection.js';
import { createActivityService } from '#lib/server/services/activity.js';
import { createAssessmentService } from '#lib/server/services/assessments.js';
import { ServiceError } from '#lib/server/services/errors.js';
import { createStatisticsService } from '#lib/server/services/statistics.js';
import { createTrainingService, type TrainingService } from '#lib/server/services/training.js';
import { seededRng } from '#lib/core/random.js';
import { createTestDatabase, uuid, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
afterEach(() => handle?.cleanup());

function setup(start = '2026-11-23T08:00:00Z') {
	handle = createTestDatabase();
	let clock = Date.parse(start);
	let seed = 1;
	const now = () => clock;
	const training = createTrainingService({
		db: handle.db,
		now,
		createRng: () => seededRng(seed++)
	});
	return {
		userId: handle.userId,
		training,
		assessments: createAssessmentService({ db: handle.db, now }),
		activity: createActivityService({ db: handle.db, now }),
		statistics: createStatisticsService({ db: handle.db, now }),
		at: (iso: string) => (clock = Date.parse(iso)),
		tick: (ms = 1000) => (clock += ms)
	};
}

let request = 0;
const targetOf = (questionId: string) =>
	(
		handle.sqlite.prepare('select target_id as t from questions where id = ?').get(questionId) as {
			t: string;
		}
	).t;

/** Answers `count` questions; `correct` decides per question whether to pick the target. */
function answer(
	training: TrainingService,
	userId: string,
	sessionId: string,
	count: number,
	correct: (index: number) => boolean = () => true,
	tick?: () => void
) {
	const responses = [];
	for (let i = 0; i < count; i++) {
		tick?.();
		const next = training.nextQuestion(userId, sessionId);
		if (next.status !== 'question') throw new Error('expected a question');
		const target = targetOf(next.question.id);
		const option = next.question.options.find((o) => (o.id === target) === correct(i))!;
		responses.push(
			training.submitAnswer(userId, sessionId, {
				questionId: next.question.id,
				selectedAnswer: option.id,
				responseTimeMs: 1500,
				replayCount: 0
			})
		);
	}
	return responses;
}

describe('assessment runs (AG-033, AG-034)', () => {
	it('start from the stored protocol, idempotently, and ask the exact blueprint', () => {
		const { userId, training } = setup();
		const requestId = uuid(++request);
		const { session, created } = training.createAssessment(userId, {
			requestId,
			protocolId: 'interval-foundation-v1'
		});
		expect(created).toBe(true);
		expect(session).toMatchObject({
			mode: 'assessment',
			assessmentProtocolId: 'interval-foundation-v1',
			questionCount: 20,
			correctCount: null
		});
		expect(
			training.createAssessment(userId, { requestId, protocolId: 'interval-foundation-v1' })
		).toMatchObject({ created: false, session: { id: session.id } });
		expect(() =>
			training.createAssessment(userId, { requestId: uuid(++request), protocolId: 'nope-v1' })
		).toThrow(ServiceError);

		answer(training, userId, session.id, 20, (i) => i % 2 === 0);
		const asked = handle.sqlite
			.prepare(
				'select target_id as target, root_midi as rootMidi from questions where session_id = ?'
			)
			.all(session.id) as { target: string; rootMidi: number }[];
		const key = (items: { target: string; rootMidi: number }[]) =>
			items.map((i) => `${i.target}@${i.rootMidi}`).sort();
		expect(key(asked)).toEqual(key(getProtocol('interval-foundation-v1')!.blueprint));
		expect(training.nextQuestion(userId, session.id).status).toBe('complete');
	});

	it('acknowledge answers without disclosing correctness until the run ends', () => {
		const { userId, training } = setup();
		const { session } = training.createAssessment(userId, {
			requestId: uuid(++request),
			protocolId: 'scale-foundation-v1'
		});
		const [first] = answer(training, userId, session.id, 1, () => false);
		expect(first.result).toBeUndefined();
		expect(typeof first.receipt?.selectedAnswer).toBe('string');
		expect(first.session.correctCount).toBeNull();
		const wire = JSON.stringify(first);
		expect(wire).not.toMatch(/isCorrect|correctAnswer|correctLabel|explanation/);

		// Restored state: a receipt, never a result.
		const state = training.getSessionState(userId, session.id);
		expect(state.current?.result).toBeNull();
		expect(state.current?.receipt?.questionId).toBe(first.receipt!.questionId);
		expect(JSON.stringify(state)).not.toMatch(/isCorrect|correctAnswer/);

		// Same answer again: the same receipt; a different answer: a conflict without the key.
		const questionId = first.receipt!.questionId;
		const again = training.submitAnswer(userId, session.id, {
			questionId,
			selectedAnswer: first.receipt!.selectedAnswer,
			responseTimeMs: 1,
			replayCount: 0
		});
		expect(again.receipt).toEqual(first.receipt);
		const options = (state.current!.question.options as { id: string }[]).map((o) => o.id);
		const other = options.find((id) => id !== first.receipt!.selectedAnswer)!;
		try {
			training.submitAnswer(userId, session.id, {
				questionId,
				selectedAnswer: other,
				responseTimeMs: 1,
				replayCount: 0
			});
			expect.unreachable();
		} catch (error) {
			expect((error as ServiceError).status).toBe(409);
			expect(JSON.stringify((error as ServiceError).details)).not.toMatch(
				/isCorrect|correctAnswer/
			);
		}

		// The summary is refused while running.
		expect(() => training.getSessionSummary(userId, session.id)).toThrow(/available when/);
	});

	it('allow one play only: answers reporting replays are refused', () => {
		const { userId, training } = setup();
		const { session } = training.createAssessment(userId, {
			requestId: uuid(++request),
			protocolId: 'chord-foundation-v1'
		});
		const next = training.nextQuestion(userId, session.id);
		if (next.status !== 'question') throw new Error('expected a question');
		expect(() =>
			training.submitAnswer(userId, session.id, {
				questionId: next.question.id,
				selectedAnswer: next.question.options[0].id,
				responseTimeMs: 1000,
				replayCount: 1
			})
		).toThrow(/played only once/);
	});

	it('keep running assessments out of the dashboard and statistics until they end', () => {
		const { userId, training, activity, statistics } = setup('2026-11-25T08:00:00Z');
		const { session } = training.createAssessment(userId, {
			requestId: uuid(++request),
			protocolId: 'interval-foundation-v1'
		});
		answer(training, userId, session.id, 19);
		const timezone = 'Europe/Rome';
		expect(activity.getActivity(userId, { timezone, period: '4w' }).totals.overall.attempts).toBe(
			0
		);
		expect(
			statistics.getStatistics(userId, { timezone, filters: { range: '7d' } }).summary.attempts
		).toBe(0);

		const [last] = answer(training, userId, session.id, 1);
		expect(last.session).toMatchObject({ status: 'completed', correctCount: 20 });
		expect(activity.getActivity(userId, { timezone, period: '4w' }).totals.overall).toEqual({
			attempts: 20,
			correct: 20
		});
		const summary = training.getSessionSummary(userId, session.id);
		expect(summary.accuracy).toBe(1);
		expect(summary.attempts.every((a) => a.isCorrect)).toBe(true);
	});

	it('mark runs ended early as incomplete', () => {
		const { userId, training } = setup();
		const { session } = training.createAssessment(userId, {
			requestId: uuid(++request),
			protocolId: 'interval-foundation-v1'
		});
		answer(training, userId, session.id, 5);
		expect(training.finishSession(userId, session.id)).toMatchObject({
			status: 'incomplete',
			correctCount: 5
		});
	});
});

describe('assessment trends (AG-035)', () => {
	it('count the first completed run of each week, never incomplete runs or other protocols', () => {
		const { userId, training, assessments, at, tick } = setup();
		const run = (
			protocolId: string,
			start: string,
			answers: number,
			correct: (i: number) => boolean
		) => {
			at(start);
			const { session } = training.createAssessment(userId, {
				requestId: uuid(++request),
				protocolId
			});
			answer(training, userId, session.id, answers, correct, () => tick());
			if (answers < 20) training.finishSession(userId, session.id);
			return session.id;
		};
		// Week of 23 Nov: an incomplete run, then two completed runs (first: 10/20, then 20/20).
		run('interval-foundation-v1', '2026-11-23T08:00:00Z', 7, () => true);
		const first = run('interval-foundation-v1', '2026-11-24T08:00:00Z', 20, (i) => i < 10);
		const second = run('interval-foundation-v1', '2026-11-25T08:00:00Z', 20, () => true);
		// Next week: one completed run, 15/20.
		const third = run('interval-foundation-v1', '2026-12-01T08:00:00Z', 20, (i) => i < 15);
		// A run of another protocol is in progress.
		at('2026-12-02T08:00:00Z');
		const active = training.createAssessment(userId, {
			requestId: uuid(++request),
			protocolId: 'chord-foundation-v1'
		}).session.id;

		at('2026-12-02T12:00:00Z');
		const overview = assessments.overview(userId, 'Europe/Rome');
		expect(overview.weekStart).toBe('2026-11-30');
		const interval = overview.protocols.find((p) => p.id === 'interval-foundation-v1')!;
		expect(
			interval.weekly.map((w) => [
				w.week,
				w.run.sessionId,
				w.accuracy,
				w.otherRuns.map((r) => r.sessionId)
			])
		).toEqual([
			['2026-11-23', first, 0.5, [second]],
			['2026-11-30', third, 0.75, []]
		]);
		expect(interval).toMatchObject({
			completedRuns: 3,
			incompleteRuns: 1,
			chance: 1 / 5,
			items: 20,
			activeSessionId: null
		});
		expect(interval.thisWeek?.run.sessionId).toBe(third);
		const chord = overview.protocols.find((p) => p.id === 'chord-foundation-v1')!;
		expect(chord).toMatchObject({ activeSessionId: active, weekly: [], completedRuns: 0 });
	});
});

describe('protocol immutability (AG-033)', () => {
	it('refuses to start when a stored protocol differs from the code', () => {
		setup();
		// Re-syncing the same protocols is a no-op.
		syncAssessmentProtocols(handle.db, ASSESSMENT_PROTOCOLS, 2);
		const changed = ASSESSMENT_PROTOCOLS.map((p, i) =>
			i === 0 ? { ...p, blueprint: p.blueprint.slice(1) } : p
		);
		expect(() => syncAssessmentProtocols(handle.db, changed, 3)).toThrow(/immutable/);
		const stored = handle.sqlite
			.prepare('select count(*) as n, min(created_at) as created from assessment_protocols')
			.get();
		expect(stored).toEqual({ n: 3, created: 1_700_000_000_000 });
	});
});
