import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, migrateDatabase } from '#lib/server/db/connection.js';
import { ServiceError } from '#lib/server/services/errors.js';
import { createTrainingService, type TrainingService } from '#lib/server/services/training.js';
import type { PublicQuestion } from '#lib/contracts/api.js';
import {
	countRows,
	createTestDatabase,
	presetConfig,
	testService,
	uuid,
	type TestDatabase
} from './helpers.js';

let handle: TestDatabase;
let service: TrainingService;
afterEach(() => handle?.cleanup());

function setup(seed = 1) {
	handle = createTestDatabase();
	service = testService(handle, { seed });
	return handle.userId;
}

function expectServiceError(fn: () => unknown, code: string, status: number) {
	try {
		fn();
	} catch (error) {
		expect(error).toBeInstanceOf(ServiceError);
		expect((error as ServiceError).code).toBe(code);
		expect((error as ServiceError).status).toBe(status);
		return error as ServiceError;
	}
	throw new Error(`Expected a ${code} error`);
}

function start(userId: string, overrides = {}, request = 1) {
	return service.createSession(userId, {
		requestId: uuid(request),
		config: presetConfig('basic-intervals', { questionCount: 10, ...overrides })
	}).session;
}

function nextQuestion(userId: string, sessionId: string): PublicQuestion {
	const next = service.nextQuestion(userId, sessionId);
	if (next.status !== 'question') throw new Error('expected a question');
	return next.question;
}

function answer(userId: string, sessionId: string, question: PublicQuestion, choice = 0) {
	return service.submitAnswer(userId, sessionId, {
		questionId: question.id,
		selectedAnswer: question.options[choice].id,
		responseTimeMs: 1200,
		replayCount: 1
	});
}

describe('session creation', () => {
	it('creates an active session with the realized configuration', () => {
		const userId = setup();
		const session = start(userId);
		expect(session).toMatchObject({
			status: 'active',
			exerciseId: 'interval-recognition',
			exerciseName: 'Interval recognition',
			category: 'interval',
			questionCount: 10,
			answeredCount: 0,
			correctCount: 0,
			endedAt: null
		});
		expect(session.config.answerPool).toEqual(['m3', 'M3', 'P4', 'P5', 'P8']);
	});

	it('returns the same session for a repeated request ID', () => {
		const userId = setup();
		const first = service.createSession(userId, {
			requestId: uuid(1),
			config: presetConfig('basic-intervals')
		});
		const second = service.createSession(userId, {
			requestId: uuid(1),
			config: presetConfig('basic-intervals')
		});
		expect(first.created).toBe(true);
		expect(second.created).toBe(false);
		expect(second.session.id).toBe(first.session.id);
		expect(countRows(handle, 'sessions')).toBe(1);
	});

	it('rejects reusing a request ID with a different configuration', () => {
		const userId = setup();
		start(userId);
		expectServiceError(() => start(userId, { tempoBpm: 120 }), 'conflict', 409);
	});

	it('rejects invalid configurations with details and creates nothing', () => {
		const userId = setup();
		const error = expectServiceError(
			() =>
				service.createSession(userId, {
					requestId: uuid(1),
					config: presetConfig('basic-intervals', { answerPool: ['m3'] })
				}),
			'invalid_config',
			400
		);
		expect(error.details).toMatchObject({ problems: [expect.stringMatching(/answerPool/)] });
		expect(countRows(handle, 'sessions')).toBe(0);
	});
});

describe('questions', () => {
	it('issues questions without the answer key', () => {
		const userId = setup();
		const session = start(userId);
		const question = nextQuestion(userId, session.id);
		expect(Object.keys(question).sort()).toEqual(
			['audio', 'category', 'id', 'options', 'prompt', 'sequence', 'sessionId'].sort()
		);
		expect(question.prompt).toBe('Which interval do you hear?');
		expect(question.sequence).toBe(1);
		expect(question.options.map((o) => o.id)).toEqual(['m3', 'M3', 'P4', 'P5', 'P8']);
	});

	it('returns the same outstanding question on repeated next requests', () => {
		const userId = setup();
		const session = start(userId);
		const first = nextQuestion(userId, session.id);
		const again = nextQuestion(userId, session.id);
		expect(again).toEqual(first);
		expect(countRows(handle, 'questions')).toBe(1);
	});

	it('keeps targets balanced across a finite session', () => {
		const userId = setup(7);
		const session = start(userId);
		for (let i = 0; i < 10; i++) answer(userId, session.id, nextQuestion(userId, session.id));
		const targets = handle.sqlite
			.prepare('select target_id as t, count(*) as n from questions group by target_id')
			.all() as { t: string; n: number }[];
		expect(targets).toHaveLength(5);
		for (const row of targets) expect(row.n).toBe(2);
	});

	it('reuses the outstanding question from another connection (another tab)', () => {
		const userId = setup();
		const session = start(userId);
		const other = openDatabase(handle.file);
		const otherService = createTrainingService({ db: other.db });
		const fromTabA = nextQuestion(userId, session.id);
		const fromTabB = otherService.nextQuestion(userId, session.id);
		expect(fromTabB).toMatchObject({ status: 'question', question: { id: fromTabA.id } });
		other.close();
		expect(countRows(handle, 'questions')).toBe(1);
	});
});

describe('answers', () => {
	it('records one scored attempt and returns feedback', () => {
		const userId = setup();
		const session = start(userId);
		const question = nextQuestion(userId, session.id);
		const { result: maybeResult, session: after } = answer(userId, session.id, question, 2);
		const result = maybeResult!;
		const target = handle.sqlite
			.prepare('select target_id as t from questions where id = ?')
			.get(question.id) as { t: string };
		expect(result).toMatchObject({
			questionId: question.id,
			selectedAnswer: 'P4',
			correctAnswer: target.t,
			isCorrect: target.t === 'P4'
		});
		expect(result.explanation.length).toBeGreaterThan(0);
		expect(after.answeredCount).toBe(1);
		expect(after.correctCount).toBe(result.isCorrect ? 1 : 0);
		const stored = handle.sqlite.prepare('select * from attempts').get() as Record<string, unknown>;
		expect(stored).toMatchObject({ response_time_ms: 1200, replay_count: 1 });
	});

	it('returns the original result for a duplicate submission', () => {
		const userId = setup();
		const session = start(userId);
		const question = nextQuestion(userId, session.id);
		const first = answer(userId, session.id, question, 1);
		const second = answer(userId, session.id, question, 1);
		expect(second.result).toEqual(first.result);
		expect(countRows(handle, 'attempts')).toBe(1);
	});

	it('rejects a different answer to an answered question as a conflict', () => {
		const userId = setup();
		const session = start(userId);
		const question = nextQuestion(userId, session.id);
		const first = answer(userId, session.id, question, 1);
		const error = expectServiceError(
			() => answer(userId, session.id, question, 3),
			'conflict',
			409
		);
		expect(error.details).toEqual({ result: first.result });
		expect(countRows(handle, 'attempts')).toBe(1);
	});

	it('rejects options that were not offered', () => {
		const userId = setup();
		const session = start(userId);
		const question = nextQuestion(userId, session.id);
		expectServiceError(
			() =>
				service.submitAnswer(userId, session.id, {
					questionId: question.id,
					selectedAnswer: 'TT',
					responseTimeMs: null,
					replayCount: 0
				}),
			'invalid_request',
			400
		);
		expect(countRows(handle, 'attempts')).toBe(0);
	});

	it('rejects unknown questions, questions of other sessions, and other users', () => {
		const userId = setup();
		const a = start(userId, {}, 1);
		const b = start(userId, {}, 2);
		const questionOfA = nextQuestion(userId, a.id);
		expectServiceError(
			() =>
				service.submitAnswer(userId, b.id, {
					questionId: questionOfA.id,
					selectedAnswer: 'm3',
					responseTimeMs: null,
					replayCount: 0
				}),
			'not_found',
			404
		);
		expectServiceError(() => service.getSessionState('someone-else', a.id), 'not_found', 404);
		expectServiceError(() => service.nextQuestion(userId, 'missing'), 'not_found', 404);
	});

	it('completes a finite session atomically with its last answer', () => {
		const userId = setup();
		const session = start(userId);
		const responses = Array.from({ length: 10 }, () =>
			answer(userId, session.id, nextQuestion(userId, session.id))
		);
		const last = responses[9];
		expect(responses.slice(0, 9).every((r) => r.session.status === 'active')).toBe(true);
		expect(last.session.status).toBe('completed');
		expect(last.session.endedAt).not.toBeNull();
		expect(service.nextQuestion(userId, session.id)).toMatchObject({ status: 'complete' });
		expect(countRows(handle, 'questions')).toBe(10);
	});

	it('rolls back the answer if completing the session fails', () => {
		const userId = setup();
		const session = start(userId);
		for (let i = 0; i < 9; i++) answer(userId, session.id, nextQuestion(userId, session.id));
		const last = nextQuestion(userId, session.id);
		handle.sqlite.exec(
			"create trigger fail_completion before update of status on sessions when new.status = 'completed' begin select raise(abort, 'simulated failure'); end"
		);
		expect(() => answer(userId, session.id, last)).toThrow(/simulated failure/);
		expect(countRows(handle, 'attempts')).toBe(9);
		expect(service.getSessionState(userId, session.id).session.status).toBe('active');
	});
});

describe('finishing', () => {
	it('marks an early finish as incomplete and keeps the outstanding question unanswered', () => {
		const userId = setup();
		const session = start(userId);
		answer(userId, session.id, nextQuestion(userId, session.id));
		nextQuestion(userId, session.id);
		const finished = service.finishSession(userId, session.id, {
			activity: { segmentId: uuid(50), activeMs: 1500 }
		});
		expect(finished).toMatchObject({
			status: 'incomplete',
			answeredCount: 1,
			activeDurationMs: 1500
		});
		expect(countRows(handle, 'attempts')).toBe(1);
	});

	it('marks a session without answers as abandoned', () => {
		const userId = setup();
		const session = start(userId);
		expect(service.finishSession(userId, session.id).status).toBe('abandoned');
	});

	it('completes an unlimited session that has answers', () => {
		const userId = setup();
		const session = start(userId, { questionCount: null });
		for (let i = 0; i < 3; i++) answer(userId, session.id, nextQuestion(userId, session.id));
		expect(service.finishSession(userId, session.id).status).toBe('completed');
	});

	it('is idempotent, and an ended session refuses new questions and answers', () => {
		const userId = setup();
		const session = start(userId);
		const question = nextQuestion(userId, session.id);
		const first = service.finishSession(userId, session.id);
		const second = service.finishSession(userId, session.id, {
			activity: { segmentId: uuid(50), activeMs: 5 }
		});
		expect(second).toEqual(first);
		expectServiceError(() => service.nextQuestion(userId, session.id), 'conflict', 409);
		expectServiceError(() => answer(userId, session.id, question), 'conflict', 409);
	});
});

describe('state, summary, and restart', () => {
	it('reports the outstanding question, then the last result', () => {
		const userId = setup();
		const session = start(userId);
		expect(service.getSessionState(userId, session.id).current).toBeNull();
		const question = nextQuestion(userId, session.id);
		expect(service.getSessionState(userId, session.id).current).toEqual({
			question,
			result: null,
			receipt: null
		});
		const { result } = answer(userId, session.id, question);
		expect(service.getSessionState(userId, session.id).current).toEqual({
			question,
			result,
			receipt: null
		});
	});

	it('preserves state across a server restart (new connection to the same file)', () => {
		const userId = setup();
		const session = start(userId);
		answer(userId, session.id, nextQuestion(userId, session.id));
		const outstanding = nextQuestion(userId, session.id);
		const before = service.getSessionState(userId, session.id);
		handle.close();

		const reopened = openDatabase(handle.file);
		migrateDatabase(reopened.db);
		const restarted = createTrainingService({ db: reopened.db });
		expect(restarted.getSessionState(userId, session.id)).toEqual(before);
		const next = restarted.nextQuestion(userId, session.id);
		expect(next).toMatchObject({ status: 'question', question: { id: outstanding.id } });
		reopened.close();
	});

	it('summarizes results with null accuracy when nothing was answered', () => {
		const userId = setup();
		const empty = start(userId, {}, 1);
		service.finishSession(userId, empty.id);
		const emptySummary = service.getSessionSummary(userId, empty.id);
		expect(emptySummary.accuracy).toBeNull();
		expect(emptySummary.medianResponseTimeMs).toBeNull();
		expect(emptySummary.perTarget.every((t) => t.attempts === 0)).toBe(true);

		const full = start(userId, {}, 2);
		for (let i = 0; i < 4; i++) answer(userId, full.id, nextQuestion(userId, full.id), i % 2);
		service.finishSession(userId, full.id);
		const summary = service.getSessionSummary(userId, full.id);
		expect(summary.session.status).toBe('incomplete');
		expect(summary.attempts).toHaveLength(4);
		expect(summary.accuracy).toBe(summary.session.correctCount! / 4);
		expect(summary.perTarget.reduce((n, t) => n + t.attempts, 0)).toBe(4);
		expect(summary.medianResponseTimeMs).toBe(1200);
		expect(summary.responseTimeSamples).toBe(4);
		expect(summary.attempts[0]).toMatchObject({ sequence: 1, replayCount: 1 });
	});

	it('lists active sessions for resuming', () => {
		const userId = setup();
		const a = start(userId, {}, 1);
		const b = start(userId, {}, 2);
		service.finishSession(userId, a.id);
		expect(service.listActiveSessions(userId).map((s) => s.id)).toEqual([b.id]);
	});
});

describe('all categories share one workflow', () => {
	it.each([
		['major-vs-minor-scales', 'scale', 'scale-recognition'],
		['seventh-chords', 'chord', 'chord-recognition']
	] as const)(
		'%s sessions are created, answered, and completed',
		(presetId, category, exerciseId) => {
			const userId = setup(11);
			const session = service.createSession(userId, {
				requestId: uuid(1),
				config: presetConfig(presetId, { questionCount: 10 })
			}).session;
			expect(session).toMatchObject({ category, exerciseId, status: 'active' });
			let last;
			for (let i = 0; i < 10; i++) {
				const question = nextQuestion(userId, session.id);
				expect(question.category).toBe(category);
				last = answer(userId, session.id, question);
			}
			expect(last?.session.status).toBe('completed');
			const summary = service.getSessionSummary(userId, session.id);
			expect(summary.attempts).toHaveLength(10);
			const stored = handle.sqlite
				.prepare('select distinct actual_playback as p from questions')
				.all() as { p: string }[];
			expect(stored.map((r) => r.p)).toEqual([category === 'chord' ? 'harmonic' : 'ascending']);
		}
	);
});
