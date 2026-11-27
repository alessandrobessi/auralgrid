import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import {
	ensureLocalProfile,
	migrateDatabase,
	openDatabase,
	syncExerciseDefinitions,
	type DatabaseHandle
} from '#lib/server/db/connection.js';
import { listExercises } from '#lib/core/exercises/registry.js';
import { seededRng } from '#lib/core/random.js';
import { createTrainingService } from '#lib/server/services/training.js';
import type { ExerciseConfig } from '#lib/core/exercises/types.js';
import { configFromPreset, getPreset } from '#lib/core/exercises/presets.js';

export interface TestDatabase extends DatabaseHandle {
	file: string;
	dir: string;
	userId: string;
	cleanup(): void;
}

/** A fresh, migrated, seeded SQLite file in a private temporary directory. */
export function createTestDatabase(): TestDatabase {
	const dir = mkdtempSync(join(tmpdir(), 'auralgrid-test-'));
	const file = join(dir, 'test.sqlite');
	const handle = openDatabase(file);
	migrateDatabase(handle.db);
	syncExerciseDefinitions(handle.db, seedsFromRegistry());
	const userId = ensureLocalProfile(handle.db, { timezone: 'Europe/Rome', now: 1_700_000_000_000 });
	return {
		...handle,
		file,
		dir,
		userId,
		cleanup() {
			try {
				handle.close();
			} catch {
				/* already closed */
			}
			rmSync(dir, { recursive: true, force: true });
		}
	};
}

export function seedsFromRegistry() {
	return listExercises().map((e) => ({
		id: e.id,
		category: e.category,
		name: e.name,
		version: e.version
	}));
}

export function countRows(handle: DatabaseHandle, table: string): number {
	return handle.db.get<{ n: number }>(sql.raw(`select count(*) as n from "${table}"`)).n;
}

/** Deterministic service: fixed clock that advances 1 s per call, seeded RNG, sequential IDs. */
export function testService(handle: DatabaseHandle, options: { seed?: number } = {}) {
	let clock = 1_700_000_000_000;
	let seed = options.seed ?? 1;
	return createTrainingService({
		db: handle.db,
		now: () => (clock += 1000),
		createRng: () => seededRng(seed++)
	});
}

export function presetConfig(presetId: string, overrides: Partial<ExerciseConfig> = {}) {
	const preset = getPreset(presetId);
	if (!preset) throw new Error(`Unknown preset ${presetId}`);
	return { ...configFromPreset(preset), ...overrides } as ExerciseConfig;
}

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
