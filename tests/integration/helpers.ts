import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import {
	ensureLocalProfile,
	migrateDatabase,
	openDatabase,
	syncAssessmentProtocols,
	syncExerciseDefinitions,
	type DatabaseHandle
} from '#lib/server/db/connection.js';
import { ASSESSMENT_PROTOCOLS } from '#lib/core/assessments/protocols.js';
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
	syncAssessmentProtocols(handle.db, ASSESSMENT_PROTOCOLS, 1_700_000_000_000);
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

export interface ScenarioAnswer {
	at: string;
	/** true/false picks the correct or a wrong option; a function picks the option id. */
	answer: boolean | ((target: string, options: string[]) => string);
	responseTimeMs?: number | null;
	replayCount?: number;
}

/**
 * A training service with an explicit clock, for seeding known data. `practise` starts a session
 * at `start` with a preset configuration and answers one question per entry, each at its own
 * instant. Sessions are finished unless `finish: false`.
 */
export function createScenario() {
	const handle = createTestDatabase();
	let clock = Date.parse('2026-01-01T00:00:00Z');
	let seed = 1;
	let request = 0;
	const training = createTrainingService({
		db: handle.db,
		now: () => clock,
		createRng: () => seededRng(seed++)
	});
	const targetOf = handle.sqlite.prepare<[string], { target_id: string }>(
		'select target_id from questions where id = ?'
	);

	function practise(
		preset: string,
		start: string,
		answers: (ScenarioAnswer | [at: string, correct: boolean])[],
		options: { finish?: boolean; activeMs?: number; config?: Partial<ExerciseConfig> } = {}
	) {
		clock = Date.parse(start);
		const { session } = training.createSession(handle.userId, {
			requestId: uuid(++request),
			config: presetConfig(preset, { questionCount: null, ...options.config })
		});
		for (const entry of answers) {
			const spec: ScenarioAnswer = Array.isArray(entry)
				? { at: entry[0], answer: entry[1] }
				: entry;
			clock = Date.parse(spec.at);
			const next = training.nextQuestion(handle.userId, session.id);
			if (next.status !== 'question') throw new Error('expected a question');
			const target = targetOf.get(next.question.id)!.target_id;
			const ids = next.question.options.map((o) => o.id);
			const selected =
				typeof spec.answer === 'function'
					? spec.answer(target, ids)
					: ids.find((id) => (id === target) === spec.answer)!;
			training.submitAnswer(handle.userId, session.id, {
				questionId: next.question.id,
				selectedAnswer: selected,
				responseTimeMs: spec.responseTimeMs === undefined ? 1000 : spec.responseTimeMs,
				replayCount: spec.replayCount ?? 0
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

	return { handle, training, practise, userId: handle.userId };
}
