import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as {
	entries: { tag: string }[];
};
const MIGRATION_COUNT = journal.entries.length;

/** A copy of the migrations folder that stops after the given number of migrations. */
function migrationsUpTo(count: number): string {
	const dir = mkdtempSync(join(tmpdir(), 'auralgrid-migrations-'));
	cpSync('drizzle', dir, { recursive: true });
	writeFileSync(
		join(dir, 'meta', '_journal.json'),
		JSON.stringify({ ...journal, entries: journal.entries.slice(0, count) })
	);
	return dir;
}

const session = (overrides: Partial<typeof sessions.$inferInsert> = {}) => ({
	id: 's1',
	userId: overrides.userId ?? handle.userId,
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
			'assessment_protocols',
			'attempts',
			'exercise_definitions',
			'questions',
			'session_activity',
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
		expect(countRows(handle, '__drizzle_migrations')).toBe(MIGRATION_COUNT);
	});

	it('upgrade a database created by the first schema without losing data', () => {
		const dir = mkdtempSync(join(tmpdir(), 'auralgrid-upgrade-'));
		const oldMigrations = migrationsUpTo(1);
		try {
			const file = join(dir, 'old.sqlite');
			const old = openDatabase(file);
			migrateDatabase(old.db, oldMigrations);
			// Only the exercises that existed with the old schema (progressions came with migration 0004).
			syncExerciseDefinitions(
				old.db,
				seedsFromRegistry().filter((e) => e.category !== 'progression')
			);
			const userId = ensureLocalProfile(old.db, { timezone: 'Europe/Rome', now: 1 });
			// Raw SQL: the current Drizzle schema has columns the old database does not.
			old.sqlite
				.prepare(
					`insert into sessions (id, user_id, exercise_id, exercise_version, mode, config_json,
					 status, started_at, active_duration_ms, creation_request_id)
					 values ('s1', ?, 'interval-recognition', '1.0.0', 'practice', '{}', 'active', 1, 42000, 'r1')`
				)
				.run(userId);
			old.close();

			const upgraded = openDatabase(file);
			migrateDatabase(upgraded.db);
			const rows = upgraded.sqlite.prepare('select id, active_duration_ms from sessions').all();
			expect(rows).toEqual([{ id: 's1', active_duration_ms: 42_000 }]);
			const tables = upgraded.sqlite
				.prepare(
					"select name from sqlite_master where name in ('session_activity', 'assessment_protocols')"
				)
				.all();
			expect(tables).toHaveLength(2);
			// Existing sessions are practice sessions without a protocol.
			expect(
				upgraded.sqlite.prepare('select assessment_protocol_id as p from sessions').get()
			).toEqual({ p: null });
			expect(
				upgraded.sqlite.prepare('select count(*) as n from __drizzle_migrations').get()
			).toEqual({ n: MIGRATION_COUNT });
			upgraded.close();
		} finally {
			rmSync(dir, { recursive: true, force: true });
			rmSync(oldMigrations, { recursive: true, force: true });
		}
	});

	it('upgrades from every earlier schema version, keeping sessions, questions, and attempts', () => {
		// Release regression (AG-052): each prior schema fixture is migrated to the latest.
		for (let version = 1; version < MIGRATION_COUNT; version++) {
			const dir = mkdtempSync(join(tmpdir(), 'auralgrid-upgrade-'));
			const oldMigrations = migrationsUpTo(version);
			try {
				const file = join(dir, 'old.sqlite');
				const old = openDatabase(file);
				migrateDatabase(old.db, oldMigrations);
				// Only the exercises that existed with the old schema (progressions came with migration 0004).
				syncExerciseDefinitions(
					old.db,
					seedsFromRegistry().filter((e) => e.category !== 'progression')
				);
				const userId = ensureLocalProfile(old.db, { timezone: 'Europe/Rome', now: 1 });
				// Raw SQL with the columns every version has.
				old.sqlite.exec(
					`insert into sessions (id, user_id, exercise_id, exercise_version, mode, config_json,
					 status, started_at, ended_at, creation_request_id)
					 values ('s1', '${userId}', 'interval-recognition', '1.0.0', 'practice', '{}', 'completed', 1, 2, 'r1');
					 insert into questions (id, session_id, sequence, target_id, root_midi, actual_playback,
					 audio_json, options_json, generator_version, catalog_version, issued_at)
					 values ('q1', 's1', 1, 'P5', 60, 'ascending', '{}', '[]', '1.0.0', '1.0.0', 1);
					 insert into attempts (id, question_id, selected_answer_id, is_correct, response_time_ms,
					 replay_count, answered_at) values ('a1', 'q1', 'P5', 1, 900, 0, 2);`
				);
				old.close();

				const upgraded = openDatabase(file);
				migrateDatabase(upgraded.db);
				expect(
					upgraded.sqlite
						.prepare(
							`select s.id, q.target_id, a.is_correct, a.response_time_ms from sessions s
							 join questions q on q.session_id = s.id join attempts a on a.question_id = q.id`
						)
						.all(),
					`from version ${version}`
				).toEqual([{ id: 's1', target_id: 'P5', is_correct: 1, response_time_ms: 900 }]);
				expect(
					upgraded.sqlite.prepare('select count(*) as n from __drizzle_migrations').get()
				).toEqual({ n: MIGRATION_COUNT });
				upgraded.close();
			} finally {
				rmSync(dir, { recursive: true, force: true });
				rmSync(oldMigrations, { recursive: true, force: true });
			}
		}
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
