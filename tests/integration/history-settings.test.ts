/**
 * History (AG-022), settings persistence (AG-023), and database failures (AG-024).
 */

import { afterEach, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { DEFAULT_PREFERENCES } from '#lib/contracts/settings.js';
import { openDatabase, migrateDatabase } from '#lib/server/db/connection.js';
import { errorResponse } from '#lib/server/http/responses.js';
import { setLogSink } from '#lib/server/log.js';
import { ServiceError } from '#lib/server/services/errors.js';
import { createHistoryService, parseHistoryFilters } from '#lib/server/services/history.js';
import { createSettingsService } from '#lib/server/services/settings.js';
import { createTrainingService, type TrainingService } from '#lib/server/services/training.js';
import { seededRng } from '#lib/core/random.js';
import { countRows, createTestDatabase, presetConfig, uuid, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
afterEach(() => handle?.cleanup());

const utc = (iso: string) => Date.parse(iso);

/** A training service whose clock the test sets explicitly. */
function setup() {
	handle = createTestDatabase();
	let clock = utc('2026-01-01T00:00:00Z');
	let seed = 1;
	const training = createTrainingService({
		db: handle.db,
		now: () => clock,
		createRng: () => seededRng(seed++)
	});
	const history = createHistoryService({ db: handle.db });
	const settings = createSettingsService({ db: handle.db, now: () => clock });
	return {
		userId: handle.userId,
		training,
		history,
		settings,
		at: (iso: string) => (clock = utc(iso))
	};
}

let request = 0;
/** Creates a session at the current clock and answers `answers` questions (first option). */
function session(
	training: TrainingService,
	userId: string,
	preset: string,
	answers: number,
	finish = true
) {
	const created = training.createSession(userId, {
		requestId: uuid(++request),
		config: presetConfig(preset, { questionCount: 10 })
	}).session;
	for (let i = 0; i < answers; i++) {
		const next = training.nextQuestion(userId, created.id);
		if (next.status !== 'question') throw new Error('expected a question');
		training.submitAnswer(userId, created.id, {
			questionId: next.question.id,
			selectedAnswer: next.question.options[0].id,
			responseTimeMs: 1000,
			replayCount: 0
		});
	}
	if (finish) training.finishSession(userId, created.id);
	return created.id;
}

describe('history (AG-022)', () => {
	it('lists every session newest first with derived counts, status, and preset', () => {
		const { userId, training, history, at } = setup();
		at('2026-03-01T10:00:00Z');
		const abandoned = session(training, userId, 'basic-intervals', 0);
		at('2026-03-02T10:00:00Z');
		const incomplete = session(training, userId, 'triads', 3);
		at('2026-03-03T10:00:00Z');
		const active = session(training, userId, 'modes', 2, false);

		const page = history.listSessions(userId, { timezone: 'Europe/Rome' });
		expect(page.total).toBe(3);
		expect(page.items.map((item) => item.id)).toEqual([active, incomplete, abandoned]);
		expect(page.items.map((item) => item.status)).toEqual(['active', 'incomplete', 'abandoned']);
		const triads = page.items[1];
		expect(triads).toMatchObject({
			exerciseName: 'Chord recognition',
			category: 'chord',
			presetName: 'Triads',
			answeredCount: 3,
			questionCount: 10
		});
		expect(triads.accuracy).toBe(triads.correctCount! / 3);
		expect(page.items[2].accuracy).toBeNull();
	});

	it('paginates without gaps or repeats, including sessions started at the same instant', () => {
		const { userId, training, history, at } = setup();
		at('2026-03-01T10:00:00Z');
		const ids = new Set<string>();
		for (let i = 0; i < 45; i++) ids.add(session(training, userId, 'basic-intervals', 0));
		const seen: string[] = [];
		for (let page = 1; page <= 3; page++) {
			const result = history.listSessions(userId, { page, timezone: 'UTC' });
			expect(result).toMatchObject({ page, pageCount: 3, total: 45 });
			seen.push(...result.items.map((item) => item.id));
		}
		expect(seen).toHaveLength(45);
		expect(new Set(seen)).toEqual(ids);
		// Out-of-range pages show the last page rather than an empty list.
		expect(history.listSessions(userId, { page: 99, timezone: 'UTC' }).page).toBe(3);
	});

	it('filters by category and status', () => {
		const { userId, training, history } = setup();
		session(training, userId, 'basic-intervals', 2);
		const chord = session(training, userId, 'triads', 0);
		session(training, userId, 'modes', 1, false);
		const chords = history.listSessions(userId, {
			filters: { category: 'chord' },
			timezone: 'UTC'
		});
		expect(chords.items.map((i) => i.id)).toEqual([chord]);
		const active = history.listSessions(userId, { filters: { status: 'active' }, timezone: 'UTC' });
		expect(active.items.map((i) => i.category)).toEqual(['scale']);
		const none = history.listSessions(userId, {
			filters: { category: 'interval', status: 'abandoned' },
			timezone: 'UTC'
		});
		expect(none).toMatchObject({ total: 0, items: [], page: 1, pageCount: 1 });
	});

	it('uses local calendar days of the profile timezone for date filters, across DST', () => {
		const { userId, training, history, at } = setup();
		// 23:30 UTC on 28 March is 00:30 on 29 March in Rome (the 23-hour DST day).
		at('2026-03-28T23:30:00Z');
		const lateUtc = session(training, userId, 'basic-intervals', 1);
		// 21:59 UTC on 29 March is 23:59 CEST, still 29 March in Rome.
		at('2026-03-29T21:59:00Z');
		const endOfDay = session(training, userId, 'basic-intervals', 1);
		at('2026-03-29T22:00:00Z');
		const nextDay = session(training, userId, 'basic-intervals', 1);

		const rome = history.listSessions(userId, {
			filters: { from: '2026-03-29', to: '2026-03-29' },
			timezone: 'Europe/Rome'
		});
		expect(rome.items.map((i) => i.id).sort()).toEqual([lateUtc, endOfDay].sort());
		const utcDay = history.listSessions(userId, {
			filters: { from: '2026-03-29', to: '2026-03-29' },
			timezone: 'UTC'
		});
		expect(utcDay.items.map((i) => i.id).sort()).toEqual([endOfDay, nextDay].sort());
		const fromOnly = history.listSessions(userId, {
			filters: { from: '2026-03-30' },
			timezone: 'Europe/Rome'
		});
		expect(fromOnly.items.map((i) => i.id)).toEqual([nextDay]);
		const toOnly = history.listSessions(userId, {
			filters: { to: '2026-03-28' },
			timezone: 'Europe/Rome'
		});
		expect(toOnly.total).toBe(0);
	});

	it('parses filters from the URL and ignores invalid values', () => {
		const params = new URLSearchParams(
			'category=chord&status=done&from=2026-02-30&to=2026-03-01&page=x'
		);
		expect(parseHistoryFilters(params)).toEqual({ category: 'chord', to: '2026-03-01' });
		expect(
			parseHistoryFilters(new URLSearchParams('from=2026-03-05&to=2026-03-01&category=drums'))
		).toEqual({ from: '2026-03-01', to: '2026-03-05' });
	});

	it('exposes stored audio for replay in the session detail without creating attempts', () => {
		const { userId, training } = setup();
		const id = session(training, userId, 'basic-intervals', 3);
		const before = countRows(handle, 'attempts');
		const summary = training.getSessionSummary(userId, id);
		expect(summary.attempts).toHaveLength(3);
		for (const attempt of summary.attempts) {
			expect(attempt.audio.events.length).toBeGreaterThan(0);
			expect(attempt.explanation).toMatch(/semitones/);
		}
		expect(countRows(handle, 'attempts')).toBe(before);
	});
});

describe('settings (AG-023)', () => {
	const valid = {
		timezone: 'America/New_York',
		theme: 'dark',
		defaultQuestionCount: null,
		instrument: 'synth',
		volume: 0.3
	};

	it('returns defaults and the profile timezone before anything is saved', () => {
		const { userId, settings } = setup();
		expect(settings.getSettings(userId)).toEqual({
			...DEFAULT_PREFERENCES,
			timezone: 'Europe/Rome'
		});
	});

	it('saves every setting and keeps them after a restart', () => {
		const { userId, settings } = setup();
		expect(settings.updateSettings(userId, valid)).toEqual(valid);
		handle.close();
		const reopened = openDatabase(handle.file);
		migrateDatabase(reopened.db);
		expect(createSettingsService({ db: reopened.db }).getSettings(userId)).toEqual(valid);
		reopened.close();
	});

	it('rejects invalid settings with field messages and saves nothing', () => {
		const { userId, settings } = setup();
		try {
			settings.updateSettings(userId, { ...valid, timezone: 'Mars/Olympus', volume: 3 });
			expect.unreachable();
		} catch (error) {
			expect(error).toBeInstanceOf(ServiceError);
			const { fields } = (error as ServiceError).details as { fields: Record<string, string> };
			expect(Object.keys(fields).sort()).toEqual(['timezone', 'volume']);
			expect(fields.timezone).toBe('Unknown timezone');
		}
		expect(countRows(handle, 'user_settings')).toBe(0);
		expect(settings.getSettings(userId).timezone).toBe('Europe/Rome');
	});

	it('does not change the configuration or results of existing sessions', () => {
		const { userId, training, settings } = setup();
		const id = session(training, userId, 'basic-intervals', 2, false);
		const before: unknown = handle.sqlite
			.prepare('select config_json, started_at, status from sessions where id = ?')
			.get(id);
		const summaryBefore = training.getSessionState(userId, id);
		settings.updateSettings(userId, { ...valid, defaultQuestionCount: 50 });
		expect(
			handle.sqlite
				.prepare('select config_json, started_at, status from sessions where id = ?')
				.get(id)
		).toEqual(before);
		expect(training.getSessionState(userId, id)).toEqual(summaryBefore);
	});

	it('falls back to the default for an invalid stored value', () => {
		const { userId, settings } = setup();
		settings.updateSettings(userId, valid);
		handle.db.run(sql`update user_settings set value_json = '"purple"' where key = 'theme'`);
		handle.db.run(sql`update user_settings set value_json = 'not json' where key = 'volume'`);
		const restore = setLogSink({ info() {}, warn() {}, error() {} });
		try {
			expect(settings.getSettings(userId)).toMatchObject({
				theme: 'system',
				volume: DEFAULT_PREFERENCES.volume,
				timezone: 'America/New_York'
			});
		} finally {
			restore();
		}
	});
});

describe('database failures (AG-024)', () => {
	it('become a safe 500 response and leave stored answers intact', async () => {
		const { userId, training } = setup();
		const id = session(training, userId, 'basic-intervals', 2, false);
		// Simulate a storage failure for new questions.
		handle.sqlite.exec(
			"create trigger fail_questions before insert on questions begin select raise(abort, 'disk I/O error (simulated)'); end"
		);
		let thrown: unknown;
		try {
			training.nextQuestion(userId, id);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeDefined();
		expect(thrown).not.toBeInstanceOf(ServiceError);

		const logged: unknown[][] = [];
		const restore = setLogSink({ info() {}, warn() {}, error: (...args) => logged.push(args) });
		const response = errorResponse(thrown, { method: 'POST', path: `/api/v1/sessions/${id}/next` });
		restore();
		expect(response.status).toBe(500);
		const body = JSON.stringify(await response.json());
		expect(body).not.toMatch(/disk|simulated|trigger|sqlite/i);
		expect(logged).toHaveLength(1);
		expect(logged[0][1]).toBe(thrown);

		// The confirmed answers are still there, and the session recovers once storage works again.
		expect(training.getSessionState(userId, id).session.answeredCount).toBe(2);
		handle.sqlite.exec('drop trigger fail_questions');
		expect(training.nextQuestion(userId, id).status).toBe('question');
	});
});
