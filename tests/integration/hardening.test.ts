/**
 * Lifecycle and concurrency hardening (AG-020) and active-duration checkpoints (AG-021).
 *
 * "Tabs" are separate connections to the same database file, as two browser tabs talking to
 * one server (or two server processes) would be. SQLite serializes their IMMEDIATE transactions.
 */

import { afterEach, describe, expect, it } from 'vitest';
import type { PublicQuestion } from '#lib/contracts/api.js';
import { seededRng } from '#lib/core/random.js';
import { openDatabase, type DatabaseHandle } from '#lib/server/db/connection.js';
import { ServiceError } from '#lib/server/services/errors.js';
import { createTrainingService, type TrainingService } from '#lib/server/services/training.js';
import { countRows, createTestDatabase, presetConfig, uuid, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
const extra: DatabaseHandle[] = [];
afterEach(() => {
	for (const connection of extra.splice(0)) connection.close();
	handle?.cleanup();
});

/** Services on separate connections sharing one clock (like tabs of one server). */
function tabs(count: number, seed = 1) {
	handle = createTestDatabase();
	let clock = 1_700_000_000_000;
	const now = () => (clock += 1000);
	let rngSeed = seed;
	const services: TrainingService[] = [];
	for (let i = 0; i < count; i++) {
		const connection = i === 0 ? handle : openDatabase(handle.file);
		if (i > 0) extra.push(connection);
		services.push(
			createTrainingService({ db: connection.db, now, createRng: () => seededRng(rngSeed++) })
		);
	}
	return { services, userId: handle.userId, advance: (ms: number) => (clock += ms) };
}

function questionOf(service: TrainingService, userId: string, sessionId: string): PublicQuestion {
	const next = service.nextQuestion(userId, sessionId);
	if (next.status !== 'question') throw new Error('expected a question');
	return next.question;
}

function expectConflict(fn: () => unknown) {
	expect(fn).toThrow(ServiceError);
	try {
		fn();
	} catch (error) {
		expect((error as ServiceError).status).toBe(409);
	}
}

/** Database-wide invariants that must hold after any sequence of API operations. */
function checkInvariants() {
	const sql = handle.sqlite;
	const violations = [
		// At most one outstanding question per session, and only as the latest question.
		...sql
			.prepare(
				`select q.session_id, count(*) as n from questions q
				 left join attempts a on a.question_id = q.id
				 where a.id is null group by q.session_id having n > 1`
			)
			.all(),
		...sql
			.prepare(
				`select q.id from questions q left join attempts a on a.question_id = q.id
				 where a.id is null and q.sequence < (select max(sequence) from questions where session_id = q.session_id)`
			)
			.all(),
		// Sequences are contiguous from 1.
		...sql
			.prepare(
				`select session_id from questions group by session_id
				 having max(sequence) <> count(*) or min(sequence) <> 1`
			)
			.all(),
		// No phantom attempts: answers only before the session ended, correctness from the snapshot,
		// and the selected answer was one of the stored options.
		...sql
			.prepare(
				`select a.id from attempts a join questions q on q.id = a.question_id
				 join sessions s on s.id = q.session_id
				 where (s.ended_at is not null and a.answered_at > s.ended_at)
				    or a.is_correct <> (a.selected_answer_id = q.target_id)
				    or not exists (select 1 from json_each(q.options_json) o
				                   where json_extract(o.value, '$.id') = a.selected_answer_id)`
			)
			.all(),
		// Finite sessions never exceed their length; completed finite sessions reached it.
		...sql
			.prepare(
				`select s.id from sessions s
				 left join questions q on q.session_id = s.id
				 left join attempts a on a.question_id = q.id
				 group by s.id
				 having (json_extract(s.config_json, '$.questionCount') is not null and
				         count(a.id) > json_extract(s.config_json, '$.questionCount'))
				     or (s.status = 'completed' and json_extract(s.config_json, '$.questionCount') is not null
				         and count(a.id) <> json_extract(s.config_json, '$.questionCount'))
				     or (s.status = 'abandoned' and count(a.id) > 0)`
			)
			.all(),
		// The cached duration equals the sum of its checkpoints.
		...sql
			.prepare(
				`select s.id from sessions s
				 where s.active_duration_ms is not
				   (select sum(active_ms) from session_activity where session_id = s.id)`
			)
			.all()
	];
	expect(violations).toEqual([]);
}

describe('multi-tab lifecycle (AG-020)', () => {
	it('creates one session for a request repeated from two tabs', () => {
		const { services, userId } = tabs(2);
		const config = presetConfig('basic-intervals');
		const a = services[0].createSession(userId, { requestId: uuid(1), config });
		const b = services[1].createSession(userId, { requestId: uuid(1), config });
		expect(a.created).toBe(true);
		expect(b).toEqual({ session: a.session, created: false });
		expect(countRows(handle, 'sessions')).toBe(1);
	});

	it('keeps one scored answer when two tabs answer the same question differently', () => {
		const { services, userId } = tabs(2);
		const [tabA, tabB] = services;
		const session = tabA.createSession(userId, {
			requestId: uuid(1),
			config: presetConfig('basic-intervals', { questionCount: 10 })
		}).session;
		const question = questionOf(tabA, userId, session.id);
		expect(questionOf(tabB, userId, session.id).id).toBe(question.id);

		const first = tabA.submitAnswer(userId, session.id, {
			questionId: question.id,
			selectedAnswer: question.options[0].id,
			responseTimeMs: 900,
			replayCount: 0
		});
		expectConflict(() =>
			tabB.submitAnswer(userId, session.id, {
				questionId: question.id,
				selectedAnswer: question.options[1].id,
				responseTimeMs: 400,
				replayCount: 2
			})
		);
		// The same answer from the other tab (a retry) returns the original result.
		const retry = tabB.submitAnswer(userId, session.id, {
			questionId: question.id,
			selectedAnswer: question.options[0].id,
			responseTimeMs: 1,
			replayCount: 9
		});
		expect(retry.result).toEqual(first.result);
		expect(countRows(handle, 'attempts')).toBe(1);
		const stored = handle.sqlite
			.prepare('select response_time_ms, replay_count from attempts')
			.get();
		expect(stored).toEqual({ response_time_ms: 900, replay_count: 0 });
		checkInvariants();
	});

	it('refuses answers and questions in one tab after the other tab finished the session', () => {
		const { services, userId } = tabs(2);
		const [tabA, tabB] = services;
		const session = tabA.createSession(userId, {
			requestId: uuid(1),
			config: presetConfig('triads', { questionCount: 10 })
		}).session;
		const q1 = questionOf(tabA, userId, session.id);
		tabA.submitAnswer(userId, session.id, {
			questionId: q1.id,
			selectedAnswer: q1.options[0].id,
			responseTimeMs: null,
			replayCount: 0
		});
		const q2 = questionOf(tabB, userId, session.id);
		expect(tabA.finishSession(userId, session.id).status).toBe('incomplete');

		expectConflict(() =>
			tabB.submitAnswer(userId, session.id, {
				questionId: q2.id,
				selectedAnswer: q2.options[0].id,
				responseTimeMs: 100,
				replayCount: 0
			})
		);
		expectConflict(() => tabB.nextQuestion(userId, session.id));
		expect(tabB.finishSession(userId, session.id).status).toBe('incomplete');
		expect(tabB.getSessionSummary(userId, session.id)).toMatchObject({
			unansweredCount: 1,
			attempts: [{ questionId: q1.id }]
		});
		expect(countRows(handle, 'attempts')).toBe(1);
		checkInvariants();
	});

	it('keeps every invariant through a long random mix of operations from three tabs', () => {
		const { services, userId, advance } = tabs(3, 7);
		const rng = seededRng(2026);
		const pick = <T>(items: readonly T[]) => items[Math.floor(rng() * items.length)];
		const sessionIds: string[] = [];
		const seen: PublicQuestion[] = [];
		const configs = [
			presetConfig('basic-intervals', { questionCount: 10 }),
			presetConfig('major-vs-minor-scales', { questionCount: 10 }),
			presetConfig('triads', { questionCount: null })
		];
		let expectedErrors = 0;

		for (let step = 0; step < 600; step++) {
			const service = pick(services);
			const operation = sessionIds.length === 0 ? 0 : Math.floor(rng() * 10);
			const sessionId = pick(sessionIds);
			advance(Math.floor(rng() * 5000));
			try {
				if (operation === 0) {
					// New or repeated creation request.
					const request = Math.floor(rng() * 6) + 1;
					const { session } = service.createSession(userId, {
						requestId: uuid(request),
						config: configs[request % configs.length]
					});
					if (!sessionIds.includes(session.id)) sessionIds.push(session.id);
				} else if (operation <= 3) {
					const next = service.nextQuestion(userId, sessionId);
					if (next.status === 'question') seen.push(next.question);
				} else if (operation <= 7) {
					// Answer a recent question, sometimes an old one, sometimes the same one twice.
					const question = rng() < 0.8 ? seen.at(-1) : pick(seen);
					if (!question) continue;
					service.submitAnswer(userId, question.sessionId, {
						questionId: question.id,
						selectedAnswer: pick(question.options).id,
						responseTimeMs: rng() < 0.2 ? null : Math.floor(rng() * 5000),
						replayCount: Math.floor(rng() * 3),
						...(rng() < 0.5
							? { activity: { segmentId: uuid(100 + (step % 4)), activeMs: step * 100 } }
							: {})
					});
				} else if (operation === 8) {
					service.recordActivity(userId, sessionId, {
						segmentId: uuid(100 + Math.floor(rng() * 4)),
						activeMs: Math.floor(rng() * 600_000)
					});
				} else if (rng() < 0.3) {
					service.finishSession(userId, sessionId);
				}
			} catch (error) {
				// Only safe, expected refusals are allowed (conflicts, foreign questions).
				expect(error).toBeInstanceOf(ServiceError);
				expect([400, 404, 409]).toContain((error as ServiceError).status);
				expectedErrors++;
			}
			checkInvariants();
		}
		expect(countRows(handle, 'attempts')).toBeGreaterThan(20);
		expect(expectedErrors).toBeGreaterThan(0);
	});
});

describe('active duration checkpoints (AG-021)', () => {
	function startSession(service: TrainingService, userId: string, questionCount: 10 | null = 10) {
		return service.createSession(userId, {
			requestId: uuid(1),
			config: presetConfig('basic-intervals', { questionCount })
		}).session;
	}

	it('keeps the maximum per visit, sums visits, and is idempotent', () => {
		const { services, userId, advance } = tabs(1);
		const [service] = services;
		const session = startSession(service, userId);
		advance(600_000);
		expect(
			service.recordActivity(userId, session.id, { segmentId: uuid(1), activeMs: 30_000 })
		).toEqual({ activeDurationMs: 30_000 });
		service.recordActivity(userId, session.id, { segmentId: uuid(1), activeMs: 30_000 });
		// An older, smaller report (e.g. a delayed request) never lowers the value.
		service.recordActivity(userId, session.id, { segmentId: uuid(1), activeMs: 10_000 });
		const total = service.recordActivity(userId, session.id, {
			segmentId: uuid(2),
			activeMs: 45_000
		});
		expect(total.activeDurationMs).toBe(75_000);
		expect(service.getSessionState(userId, session.id).session.activeDurationMs).toBe(75_000);
		checkInvariants();
	});

	it('never exceeds the time since the session started', () => {
		const { services, userId } = tabs(1);
		const [service] = services;
		const session = startSession(service, userId);
		const { activeDurationMs } = service.recordActivity(userId, session.id, {
			segmentId: uuid(1),
			activeMs: 86_400_000
		});
		expect(activeDurationMs).toBeLessThanOrEqual(5_000);
	});

	it('saves the duration with the last answer that completes the session', () => {
		const { services, userId, advance } = tabs(1);
		const [service] = services;
		const session = service.createSession(userId, {
			requestId: uuid(1),
			config: presetConfig('basic-intervals', { questionCount: 10 })
		}).session;
		advance(3_600_000);
		let response;
		for (let i = 1; i <= 10; i++) {
			const question = questionOf(service, userId, session.id);
			response = service.submitAnswer(userId, session.id, {
				questionId: question.id,
				selectedAnswer: question.options[0].id,
				responseTimeMs: 1000,
				replayCount: 0,
				activity: { segmentId: uuid(9), activeMs: i * 20_000 }
			});
		}
		expect(response?.session).toMatchObject({ status: 'completed', activeDurationMs: 200_000 });
		// Late checkpoints (e.g. a page-hide beacon) are refused once the session has ended.
		expectConflict(() =>
			service.recordActivity(userId, session.id, { segmentId: uuid(9), activeMs: 999_000 })
		);
		expect(service.getSessionState(userId, session.id).session.activeDurationMs).toBe(200_000);
	});

	it('stays null for sessions that never reported activity', () => {
		const { services, userId } = tabs(1);
		const session = startSession(services[0], userId);
		expect(services[0].finishSession(userId, session.id).activeDurationMs).toBeNull();
	});

	it('rolls back the checkpoint when the answer it came with is refused', () => {
		const { services, userId, advance } = tabs(1);
		const [service] = services;
		const session = startSession(service, userId);
		advance(60_000);
		const question = questionOf(service, userId, session.id);
		expect(() =>
			service.submitAnswer(userId, session.id, {
				questionId: question.id,
				selectedAnswer: 'not-an-option',
				responseTimeMs: 1,
				replayCount: 0,
				activity: { segmentId: uuid(1), activeMs: 30_000 }
			})
		).toThrow(ServiceError);
		expect(countRows(handle, 'session_activity')).toBe(0);
		expect(service.getSessionState(userId, session.id).session.activeDurationMs).toBeNull();
	});
});
