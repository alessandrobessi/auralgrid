/**
 * Activity queries (AG-025): exact daily and category totals from known seeded data.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { seededRng } from '#lib/core/random.js';
import { createActivityService } from '#lib/server/services/activity.js';
import { createTrainingService } from '#lib/server/services/training.js';
import { createTestDatabase, presetConfig, uuid, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
afterEach(() => handle?.cleanup());

const PRESET = { interval: 'basic-intervals', scale: 'major-vs-minor-scales', chord: 'triads' };
type Category = keyof typeof PRESET;

function setup(today: string) {
	handle = createTestDatabase();
	let clock = Date.parse('2026-01-01T00:00:00Z');
	let seed = 1;
	let request = 0;
	const training = createTrainingService({
		db: handle.db,
		now: () => clock,
		createRng: () => seededRng(seed++)
	});
	const activity = createActivityService({ db: handle.db, now: () => Date.parse(today) });
	const targetOf = handle.sqlite.prepare<[string], { target_id: string }>(
		'select target_id from questions where id = ?'
	);

	/**
	 * Starts a session at `start` and answers one question per entry of `answers` (true =
	 * correct), each at its own instant. Leaves the session active unless `finish`.
	 */
	function practise(
		category: Category,
		start: string,
		answers: [iso: string, correct: boolean][],
		options: { finish?: boolean; activeMs?: number } = {}
	) {
		clock = Date.parse(start);
		const { session } = training.createSession(handle.userId, {
			requestId: uuid(++request),
			config: presetConfig(PRESET[category], { questionCount: null })
		});
		for (const [iso, correct] of answers) {
			clock = Date.parse(iso);
			const next = training.nextQuestion(handle.userId, session.id);
			if (next.status !== 'question') throw new Error('expected a question');
			const target = targetOf.get(next.question.id)!.target_id;
			const option = next.question.options.find((o) => (o.id === target) === correct)!;
			training.submitAnswer(handle.userId, session.id, {
				questionId: next.question.id,
				selectedAnswer: option.id,
				responseTimeMs: 1000,
				replayCount: 0
			});
		}
		if (options.activeMs !== undefined) {
			handle.sqlite
				.prepare('update sessions set active_duration_ms = ? where id = ?')
				.run(options.activeMs, session.id);
		}
		if (options.finish !== false) training.finishSession(handle.userId, session.id);
		return session.id;
	}

	return { activity, practise, training, userId: handle.userId };
}

describe('activity queries (AG-025)', () => {
	it('returns valid zero-activity data when nothing was recorded', () => {
		const { activity, userId } = setup('2026-11-28T12:00:00Z');
		const result = activity.getActivity(userId, { timezone: 'Europe/Rome', period: '12w' });
		expect(result.today).toBe('2026-11-28');
		expect(result.days).toEqual({});
		expect(result.totals).toEqual({
			overall: { attempts: 0, correct: 0 },
			byCategory: {
				interval: { attempts: 0, correct: 0 },
				scale: { attempts: 0, correct: 0 },
				chord: { attempts: 0, correct: 0 }
			},
			activeDays: 0,
			sessions: 0,
			practiceMs: null,
			measuredSessions: 0
		});
		expect(result.streaks).toEqual({ current: 0, longest: 0 });
		expect(result.lifetimeAttempts).toBe(0);
		expect(result.layout.weeks).toHaveLength(12);
	});

	it('produces exact daily, category, and period totals from known data', () => {
		const { activity, practise, userId } = setup('2026-11-28T12:00:00Z');
		// 26 Nov: 3 intervals (2 correct) and 2 chords (0 correct), in two sessions.
		practise(
			'interval',
			'2026-11-26T08:00:00Z',
			[
				['2026-11-26T08:01:00Z', true],
				['2026-11-26T08:02:00Z', false],
				['2026-11-26T08:03:00Z', true]
			],
			{ activeMs: 180_000 }
		);
		practise('chord', '2026-11-26T18:00:00Z', [
			['2026-11-26T18:01:00Z', false],
			['2026-11-26T18:02:00Z', false]
		]);
		// 28 Nov (today): 1 scale, correct; still in progress.
		practise('scale', '2026-11-28T09:00:00Z', [['2026-11-28T09:01:00Z', true]], {
			finish: false,
			activeMs: 60_000
		});
		// A session without answers counts as a session but not as activity.
		practise('chord', '2026-11-27T10:00:00Z', []);
		// Outside the 4-week period (starts Monday 2 November).
		practise('interval', '2026-11-01T10:00:00Z', [['2026-11-01T10:01:00Z', true]]);

		const result = activity.getActivity(userId, { timezone: 'Europe/Rome', period: '4w' });
		expect(result.layout.start).toBe('2026-11-02');
		expect(Object.keys(result.days).sort()).toEqual(['2026-11-26', '2026-11-27', '2026-11-28']);
		expect(result.days['2026-11-26']).toEqual({
			date: '2026-11-26',
			overall: { attempts: 5, correct: 2 },
			byCategory: {
				interval: { attempts: 3, correct: 2 },
				scale: { attempts: 0, correct: 0 },
				chord: { attempts: 2, correct: 0 }
			},
			sessions: 2,
			practiceMs: 180_000
		});
		expect(result.days['2026-11-27']).toMatchObject({
			overall: { attempts: 0, correct: 0 },
			sessions: 1,
			practiceMs: null
		});
		expect(result.days['2026-11-28'].byCategory.scale).toEqual({ attempts: 1, correct: 1 });
		expect(result.totals).toEqual({
			overall: { attempts: 6, correct: 3 },
			byCategory: {
				interval: { attempts: 3, correct: 2 },
				scale: { attempts: 1, correct: 1 },
				chord: { attempts: 2, correct: 0 }
			},
			activeDays: 2,
			sessions: 4,
			practiceMs: 240_000,
			measuredSessions: 2
		});
		// Lifetime: 26 Nov and 28 Nov are active, 27 Nov is not; 1 Nov is a separate day.
		expect(result.streaks).toEqual({ current: 1, longest: 1 });
		expect(result.lifetimeAttempts).toBe(7);

		// The 12-week period includes 1 November.
		const longer = activity.getActivity(userId, { timezone: 'Europe/Rome', period: '12w' });
		expect(longer.totals.overall).toEqual({ attempts: 7, correct: 4 });
		expect(longer.totals.activeDays).toBe(3);
	});

	it('dates attempts by local day in the profile timezone, including DST days', () => {
		const { activity, practise, userId } = setup('2026-03-30T12:00:00Z');
		practise('interval', '2026-03-28T22:00:00Z', [
			['2026-03-28T22:59:59Z', true], // 23:59:59 on 28 March in Rome
			['2026-03-28T23:00:00Z', true], // 00:00 on 29 March in Rome (23-hour day)
			['2026-03-29T21:59:59Z', false], // 23:59:59 CEST on 29 March
			['2026-03-29T22:00:00Z', true] // 00:00 on 30 March
		]);
		const rome = activity.getActivity(userId, { timezone: 'Europe/Rome', period: '4w' });
		expect(rome.days['2026-03-28'].overall).toEqual({ attempts: 1, correct: 1 });
		expect(rome.days['2026-03-29'].overall).toEqual({ attempts: 2, correct: 1 });
		expect(rome.days['2026-03-30'].overall).toEqual({ attempts: 1, correct: 1 });
		expect(rome.streaks).toEqual({ current: 3, longest: 3 });

		const utc = activity.getActivity(userId, { timezone: 'UTC', period: '4w' });
		expect(utc.days['2026-03-28'].overall.attempts).toBe(2);
		expect(utc.days['2026-03-29'].overall.attempts).toBe(2);
		expect(utc.days['2026-03-30']).toBeUndefined();
		// Today (30 March in UTC) has no activity yet, so the streak ends yesterday.
		expect(utc.streaks).toEqual({ current: 2, longest: 2 });
	});

	it('computes current and longest streaks over all recorded days', () => {
		const { activity, practise, userId } = setup('2026-11-28T12:00:00Z');
		for (const day of ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04']) {
			practise('chord', `${day}T10:00:00Z`, [[`${day}T10:01:00Z`, true]]);
		}
		for (const day of ['2026-11-26', '2026-11-27']) {
			practise('scale', `${day}T10:00:00Z`, [[`${day}T10:01:00Z`, false]]);
		}
		const result = activity.getActivity(userId, { timezone: 'Europe/Rome', period: '4w' });
		// June is outside the period but counts for the lifetime longest streak.
		expect(result.streaks).toEqual({ current: 2, longest: 4 });
		expect(result.totals.activeDays).toBe(2);
	});

	it('ignores issued questions that were never answered', () => {
		const { activity, practise, training, userId } = setup('2026-11-28T12:00:00Z');
		const id = practise('interval', '2026-11-28T08:00:00Z', [['2026-11-28T08:01:00Z', true]], {
			finish: false
		});
		expect(training.nextQuestion(userId, id).status).toBe('question');
		const result = activity.getActivity(userId, { timezone: 'Europe/Rome', period: '4w' });
		expect(result.totals.overall).toEqual({ attempts: 1, correct: 1 });
		expect(result.lifetimeAttempts).toBe(1);
	});
});
