import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import {
	ensureLocalProfile,
	migrateDatabase,
	openDatabase,
	syncExerciseDefinitions
} from '#lib/server/db/connection.js';
import { attempts, questions, sessions } from '#lib/server/db/schema.js';
import { countRows, createTestDatabase, seedsFromRegistry, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
afterEach(() => handle?.cleanup());

const session = (overrides: Partial<typeof sessions.$inferInsert> = {}) => ({
	id: 's1',
	userId: handle.userId,
	exerciseId: 'interval-recognition',
	exerciseVersion: '1.0.0',
	mode: 'practice',
	configJson: '{}',
	status: 'active',
	startedAt: 1,
	creationRequestId: 'r1',
	...overrides
});

const question = (overrides: Partial<typeof questions.$inferInsert> = {}) => ({
	id: 'q1',
	sessionId: 's1',
	sequence: 1,
	targetId: 'm3',
	rootMidi: 60,
	actualPlayback: 'ascending',
	audioJson: '{}',
	optionsJson: '[]',
	generatorVersion: '1.0.0',
	catalogVersion: '1.0.0',
	issuedAt: 1,
	...overrides
});

const attempt = (overrides: Partial<typeof attempts.$inferInsert> = {}) => ({
	id: 'a1',
	questionId: 'q1',
	selectedAnswerId: 'm3',
	isCorrect: true,
	responseTimeMs: 1000,
	replayCount: 0,
	answeredAt: 2,
	...overrides
});

describe('migrations', () => {
	it('create every MVP table on a fresh database', () => {
		handle = createTestDatabase();
		const tables = handle.sqlite
			.prepare(
				"select name from sqlite_master where type = 'table' and name not like '\\_%' escape '\\' and name not like 'sqlite%'"
			)
			.all()
			.map((row) => (row as { name: string }).name)
			.sort();
		expect(tables).toEqual([
			'attempts',
			'exercise_definitions',
			'questions',
			'sessions',
			'user_settings',
			'users'
		]);
	});

	it('can be applied twice safely without changing data', () => {
		handle = createTestDatabase();
		handle.db.insert(sessions).values(session()).run();
		migrateDatabase(handle.db);
		migrateDatabase(handle.db);
		expect(countRows(handle, 'sessions')).toBe(1);
		expect(countRows(handle, '__drizzle_migrations')).toBe(1);
	});

	it('creates the required indexes', () => {
		handle = createTestDatabase();
		const indexes = handle.sqlite
			.prepare("select name from sqlite_master where type = 'index' and name not like 'sqlite%'")
			.all()
			.map((row) => (row as { name: string }).name);
		expect(indexes).toEqual(
			expect.arrayContaining([
				'sessions_user_started_idx',
				'sessions_user_exercise_started_idx',
				'questions_session_sequence_unique',
				'attempts_question_unique',
				'attempts_answered_idx'
			])
		);
	});
});

describe('connection settings', () => {
	it('enforces foreign keys and uses WAL mode', () => {
		handle = createTestDatabase();
		expect(handle.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
		expect(handle.sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
		expect(() =>
			handle.db
				.insert(questions)
				.values(question({ sessionId: 'missing' }))
				.run()
		).toThrow(/FOREIGN KEY/);
		expect(() =>
			handle.db
				.insert(sessions)
				.values(session({ userId: 'nobody' }))
				.run()
		).toThrow(/FOREIGN KEY/);
	});
});

describe('constraints', () => {
	it('allow one question per sequence and one attempt per question', () => {
		handle = createTestDatabase();
		handle.db.insert(sessions).values(session()).run();
		handle.db.insert(questions).values(question()).run();
		expect(() =>
			handle.db
				.insert(questions)
				.values(question({ id: 'q2' }))
				.run()
		).toThrow(/UNIQUE/);
		handle.db.insert(attempts).values(attempt()).run();
		expect(() =>
			handle.db
				.insert(attempts)
				.values(attempt({ id: 'a2' }))
				.run()
		).toThrow(/UNIQUE/);
	});

	it('make session creation request IDs unique per user', () => {
		handle = createTestDatabase();
		handle.db.insert(sessions).values(session()).run();
		expect(() =>
			handle.db
				.insert(sessions)
				.values(session({ id: 's2' }))
				.run()
		).toThrow(/UNIQUE/);
	});

	it('reject invalid statuses, end times, and values', () => {
		handle = createTestDatabase();
		expect(() =>
			handle.db
				.insert(sessions)
				.values(session({ status: 'paused' }))
				.run()
		).toThrow(/CHECK/);
		expect(() =>
			handle.db
				.insert(sessions)
				.values(session({ status: 'completed', endedAt: null }))
				.run()
		).toThrow(/CHECK/);
		expect(() =>
			handle.db
				.insert(sessions)
				.values(session({ endedAt: 5 }))
				.run()
		).toThrow(/CHECK/);
		handle.db.insert(sessions).values(session()).run();
		expect(() =>
			handle.db
				.insert(questions)
				.values(question({ sequence: 0 }))
				.run()
		).toThrow(/CHECK/);
		expect(() =>
			handle.db
				.insert(questions)
				.values(question({ rootMidi: 128 }))
				.run()
		).toThrow(/CHECK/);
		handle.db.insert(questions).values(question()).run();
		expect(() =>
			handle.db
				.insert(attempts)
				.values(attempt({ replayCount: -1 }))
				.run()
		).toThrow(/CHECK/);
	});
});

describe('seeding', () => {
	it('creates the local profile once and returns it on later runs', () => {
		handle = createTestDatabase();
		const again = ensureLocalProfile(handle.db, { timezone: 'UTC', now: 5 });
		expect(again).toBe(handle.userId);
		expect(countRows(handle, 'users')).toBe(1);
	});

	it('syncs exercise definitions idempotently', () => {
		handle = createTestDatabase();
		syncExerciseDefinitions(handle.db, seedsFromRegistry());
		syncExerciseDefinitions(handle.db, seedsFromRegistry());
		expect(countRows(handle, 'exercise_definitions')).toBe(seedsFromRegistry().length);
	});

	it('preserves data when the database is closed and reopened', () => {
		handle = createTestDatabase();
		handle.db.insert(sessions).values(session()).run();
		handle.close();
		const reopened = openDatabase(handle.file);
		migrateDatabase(reopened.db);
		expect(reopened.db.select().from(sessions).all()).toHaveLength(1);
		expect(ensureLocalProfile(reopened.db, { timezone: 'UTC', now: 9 })).toBe(handle.userId);
		reopened.close();
	});
});

describe('version control hygiene', () => {
	it('ignores real databases, WAL files, and backups', () => {
		const paths = [
			'data/auralgrid.sqlite',
			'data/auralgrid.sqlite-wal',
			'data/auralgrid.sqlite-shm',
			'backups/2026.sqlite',
			'elsewhere.db'
		];
		const ignored = execFileSync('git', ['check-ignore', ...paths], { encoding: 'utf8' })
			.trim()
			.split('\n');
		expect(ignored).toEqual(paths);
	});
});
