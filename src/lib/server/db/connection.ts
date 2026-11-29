/**
 * SQLite connection, migrations, and idempotent seeding (ADR 0002, ADR 0007).
 */

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { asc, eq, sql } from 'drizzle-orm';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.js';

export type AppDatabase = BetterSQLite3Database<typeof schema>;

export interface DatabaseHandle {
	db: AppDatabase;
	sqlite: Database.Database;
	close(): void;
}

/** Default location of the versioned SQL migrations, relative to the working directory. */
export const DEFAULT_MIGRATIONS_DIR = 'drizzle';

/**
 * Opens (and creates, if needed) a SQLite database file. Foreign keys are enforced on the
 * connection; WAL mode and a bounded busy timeout are enabled for file databases.
 */
export function openDatabase(file: string): DatabaseHandle {
	if (file !== ':memory:') mkdirSync(dirname(resolve(file)), { recursive: true });
	const sqlite = new Database(file);
	sqlite.pragma('foreign_keys = ON');
	sqlite.pragma('busy_timeout = 5000');
	if (file !== ':memory:') sqlite.pragma('journal_mode = WAL');
	const db = drizzle(sqlite, { schema });
	return { db, sqlite, close: () => sqlite.close() };
}

/**
 * Applies pending migrations. Safe to run repeatedly; never drops or resets data.
 *
 * Some migrations rebuild a table (SQLite cannot alter a CHECK constraint in place). SQLite's
 * documented procedure needs foreign-key enforcement off during the rebuild, which cannot be
 * switched inside the migration transaction, so it is switched here, around the migration, and
 * the database is checked for foreign-key violations before enforcement resumes (ADR 0017).
 */
export function migrateDatabase(db: AppDatabase, migrationsDir = DEFAULT_MIGRATIONS_DIR): void {
	db.run(sql`PRAGMA foreign_keys = OFF`);
	try {
		migrate(db, { migrationsFolder: resolve(migrationsDir) });
		const violations = db.all(sql`PRAGMA foreign_key_check`);
		if (violations.length > 0) {
			throw new Error(`Migration left ${violations.length} foreign-key violations`);
		}
	} finally {
		db.run(sql`PRAGMA foreign_keys = ON`);
	}
}

export interface ExerciseSeed {
	id: string;
	category: 'interval' | 'scale' | 'chord' | 'progression';
	name: string;
	version: string;
}

/** Inserts or updates the exercise definitions offered by this application version. */
export function syncExerciseDefinitions(db: AppDatabase, exercises: readonly ExerciseSeed[]): void {
	db.transaction((tx) => {
		for (const exercise of exercises) {
			tx.insert(schema.exerciseDefinitions)
				.values({
					id: exercise.id,
					category: exercise.category,
					name: exercise.name,
					currentVersion: exercise.version,
					active: true
				})
				.onConflictDoUpdate({
					target: schema.exerciseDefinitions.id,
					set: {
						category: exercise.category,
						name: exercise.name,
						currentVersion: exercise.version,
						active: true
					}
				})
				.run();
		}
	});
}

export interface ProtocolSeed {
	id: string;
	category: string;
	version: number;
	config: unknown;
	blueprint: unknown;
}

/**
 * Inserts missing assessment protocols. Protocols are immutable (ADR 0012): if a stored protocol
 * differs from the code with the same ID, startup fails instead of changing what past
 * assessments were measured against. A changed protocol needs a new ID.
 */
export function syncAssessmentProtocols(
	db: AppDatabase,
	protocols: readonly ProtocolSeed[],
	now: number
): void {
	db.transaction((tx) => {
		for (const protocol of protocols) {
			const configJson = JSON.stringify(protocol.config);
			const blueprintJson = JSON.stringify(protocol.blueprint);
			const stored = tx
				.select()
				.from(schema.assessmentProtocols)
				.where(eq(schema.assessmentProtocols.id, protocol.id))
				.get();
			if (!stored) {
				tx.insert(schema.assessmentProtocols)
					.values({
						id: protocol.id,
						category: protocol.category,
						version: protocol.version,
						configJson,
						blueprintJson,
						createdAt: now
					})
					.run();
			} else if (
				stored.configJson !== configJson ||
				stored.blueprintJson !== blueprintJson ||
				stored.category !== protocol.category ||
				stored.version !== protocol.version
			) {
				throw new Error(
					`Assessment protocol ${protocol.id} differs from the stored version. ` +
						'Protocols are immutable: release the change under a new protocol ID.'
				);
			}
		}
	});
}

export interface ProfileSeed {
	timezone: string;
	now: number;
	displayName?: string;
}

/**
 * Returns the local profile's ID, creating the profile on first run. The application is
 * single-user (ADR 0001): the oldest profile is the local one, and clients never choose it.
 */
export function ensureLocalProfile(db: AppDatabase, seed: ProfileSeed): string {
	return db.transaction(
		(tx) => {
			const existing = tx
				.select({ id: schema.users.id })
				.from(schema.users)
				.orderBy(asc(schema.users.createdAt), asc(schema.users.id))
				.limit(1)
				.get();
			if (existing) return existing.id;
			const id = randomUUID();
			tx.insert(schema.users)
				.values({
					id,
					displayName: seed.displayName ?? 'Local musician',
					timezone: seed.timezone,
					createdAt: seed.now,
					updatedAt: seed.now
				})
				.run();
			return id;
		},
		{ behavior: 'immediate' }
	);
}

export { isValidTimezone } from '#lib/core/time/zoned.js';
