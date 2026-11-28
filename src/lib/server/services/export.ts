/**
 * Data export (roadmap §6.3, §9.5, AG-036; ADR 0012).
 *
 * - CSV: one row per committed attempt, with stable IDs, UTC timestamps, configuration and
 *   version references, target, answer, correctness, timing, replays, root, playback, and
 *   instrument. Optional filters: local date range and category.
 * - JSON: a versioned document with the profile, settings, protocols, and every session with its
 *   questions and attempts.
 *
 * Exports only read, inside one transaction (a consistent snapshot). Runs of an assessment that
 * is still in progress are left out of both formats, because exporting them would disclose the
 * answers before the run ends; the JSON document reports how many were left out.
 */

import { and, asc, eq, gte, lt, type SQL } from 'drizzle-orm';
import { CATALOG_VERSION } from '#lib/core/music/catalog.js';
import { toCsv, type CsvValue } from '#lib/core/export/csv.js';
import { structureLabel } from '#lib/core/exercises/describe.js';
import { CATEGORIES, type Category, type ExerciseConfig } from '#lib/core/exercises/types.js';
import { midiToNoteName } from '#lib/core/music/midi.js';
import {
	addDays,
	isLocalDate,
	localDateOf,
	startOfLocalDay,
	type LocalDate
} from '#lib/core/time/zoned.js';
import type { AppDatabase } from '../db/connection.js';
import {
	assessmentProtocols,
	attempts,
	exerciseDefinitions,
	questions,
	sessions,
	userSettings,
	users
} from '../db/schema.js';
import { invalid } from './errors.js';
import { disclosedAttempts } from './scored.js';

export const EXPORT_SCHEMA_VERSION = 1;

export const CSV_COLUMNS = [
	'attempt_id',
	'session_id',
	'question_id',
	'answered_at_utc',
	'local_date',
	'category',
	'exercise_id',
	'exercise_version',
	'mode',
	'preset_id',
	'assessment_protocol_id',
	'sequence',
	'target',
	'target_label',
	'selected',
	'selected_label',
	'is_correct',
	'response_time_ms',
	'replay_count',
	'root_midi',
	'root_note',
	'actual_playback',
	'configured_playback',
	'instrument',
	'tempo_bpm',
	'generator_version',
	'catalog_version'
] as const;

export interface ExportFilters {
	from?: LocalDate;
	to?: LocalDate;
	category?: Category;
}

/** Validates optional CSV filters from URL parameters; invalid values are a 400 error. */
export function parseExportFilters(params: URLSearchParams): ExportFilters {
	const filters: ExportFilters = {};
	for (const key of ['from', 'to'] as const) {
		const value = params.get(key);
		if (value === null || value === '') continue;
		if (!isLocalDate(value)) throw invalid(`"${key}" must be a date (YYYY-MM-DD)`);
		filters[key] = value;
	}
	if (filters.from && filters.to && filters.to < filters.from) {
		throw invalid('"to" must not be before "from"');
	}
	const category = params.get('category');
	if (category) {
		if (!(CATEGORIES as readonly string[]).includes(category)) {
			throw invalid(`"category" must be one of ${CATEGORIES.join(', ')}`);
		}
		filters.category = category as Category;
	}
	return filters;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

export function createExportService({
	db,
	now = Date.now
}: {
	db: AppDatabase;
	now?: () => number;
}) {
	function attemptsCsv(userId: string, timezone: string, filters: ExportFilters = {}): string {
		return db.transaction((tx) => {
			const conditions: SQL[] = [eq(sessions.userId, userId), disclosedAttempts];
			if (filters.from) {
				conditions.push(gte(attempts.answeredAt, startOfLocalDay(filters.from, timezone)));
			}
			if (filters.to) {
				conditions.push(lt(attempts.answeredAt, startOfLocalDay(addDays(filters.to, 1), timezone)));
			}
			if (filters.category) conditions.push(eq(exerciseDefinitions.category, filters.category));
			const rows = tx
				.select({ attempt: attempts, question: questions, session: sessions })
				.from(attempts)
				.innerJoin(questions, eq(questions.id, attempts.questionId))
				.innerJoin(sessions, eq(sessions.id, questions.sessionId))
				.innerJoin(exerciseDefinitions, eq(exerciseDefinitions.id, sessions.exerciseId))
				.where(and(...conditions))
				.orderBy(asc(attempts.answeredAt), asc(attempts.id))
				.all();

			const configs = new Map<string, ExerciseConfig>();
			const values: CsvValue[][] = rows.map(({ attempt, question, session }) => {
				let config = configs.get(session.id);
				if (!config)
					configs.set(session.id, (config = JSON.parse(session.configJson) as ExerciseConfig));
				const options = JSON.parse(question.optionsJson) as { id: string; label: string }[];
				const label = (id: string) =>
					options.find((o) => o.id === id)?.label ?? structureLabel(config.category, id);
				return [
					attempt.id,
					session.id,
					question.id,
					iso(attempt.answeredAt),
					localDateOf(attempt.answeredAt, timezone),
					config.category,
					session.exerciseId,
					session.exerciseVersion,
					session.mode,
					config.presetId ?? null,
					session.assessmentProtocolId,
					question.sequence,
					question.targetId,
					label(question.targetId),
					attempt.selectedAnswerId,
					label(attempt.selectedAnswerId),
					attempt.isCorrect,
					attempt.responseTimeMs,
					attempt.replayCount,
					question.rootMidi,
					midiToNoteName(question.rootMidi),
					question.actualPlayback,
					config.playback,
					config.instrument,
					config.tempoBpm,
					question.generatorVersion,
					question.catalogVersion
				];
			});
			return toCsv(CSV_COLUMNS, values);
		});
	}

	function json(userId: string) {
		return db.transaction((tx) => {
			const profile = tx.select().from(users).where(eq(users.id, userId)).get();
			const settingsRows = tx
				.select()
				.from(userSettings)
				.where(eq(userSettings.userId, userId))
				.all();
			const protocolRows = tx
				.select()
				.from(assessmentProtocols)
				.orderBy(asc(assessmentProtocols.id))
				.all();
			const sessionRows = tx
				.select()
				.from(sessions)
				.where(eq(sessions.userId, userId))
				.orderBy(asc(sessions.startedAt), asc(sessions.id))
				.all();
			const running = sessionRows.filter((s) => s.mode === 'assessment' && s.status === 'active');
			const exported = sessionRows.filter((s) => !running.includes(s));
			const questionRows = tx
				.select({ question: questions, attempt: attempts })
				.from(questions)
				.innerJoin(sessions, eq(sessions.id, questions.sessionId))
				.leftJoin(attempts, eq(attempts.questionId, questions.id))
				.where(eq(sessions.userId, userId))
				.orderBy(asc(questions.sessionId), asc(questions.sequence))
				.all();
			const bySession = new Map<string, typeof questionRows>();
			for (const row of questionRows) {
				let list = bySession.get(row.question.sessionId);
				if (!list) bySession.set(row.question.sessionId, (list = []));
				list.push(row);
			}

			return {
				format: 'auralgrid-export',
				schemaVersion: EXPORT_SCHEMA_VERSION,
				exportedAt: iso(now()),
				catalogVersion: CATALOG_VERSION,
				profile: profile
					? {
							id: profile.id,
							displayName: profile.displayName,
							timezone: profile.timezone,
							createdAt: iso(profile.createdAt)
						}
					: null,
				settings: Object.fromEntries(
					settingsRows.map((row) => [row.key, JSON.parse(row.valueJson) as unknown])
				),
				protocols: protocolRows.map((row) => ({
					id: row.id,
					category: row.category,
					version: row.version,
					config: JSON.parse(row.configJson) as unknown,
					blueprint: JSON.parse(row.blueprintJson) as unknown,
					createdAt: iso(row.createdAt)
				})),
				sessions: exported.map((session) => ({
					id: session.id,
					exerciseId: session.exerciseId,
					exerciseVersion: session.exerciseVersion,
					mode: session.mode,
					status: session.status,
					assessmentProtocolId: session.assessmentProtocolId,
					startedAt: iso(session.startedAt),
					endedAt: iso(session.endedAt),
					activeDurationMs: session.activeDurationMs,
					config: JSON.parse(session.configJson) as unknown,
					questions: (bySession.get(session.id) ?? []).map(({ question, attempt }) => ({
						id: question.id,
						sequence: question.sequence,
						target: question.targetId,
						rootMidi: question.rootMidi,
						actualPlayback: question.actualPlayback,
						options: JSON.parse(question.optionsJson) as unknown,
						audio: JSON.parse(question.audioJson) as unknown,
						generatorVersion: question.generatorVersion,
						catalogVersion: question.catalogVersion,
						issuedAt: iso(question.issuedAt),
						attempt: attempt
							? {
									id: attempt.id,
									selected: attempt.selectedAnswerId,
									isCorrect: attempt.isCorrect,
									responseTimeMs: attempt.responseTimeMs,
									replayCount: attempt.replayCount,
									answeredAt: iso(attempt.answeredAt)
								}
							: null
					}))
				})),
				excluded: { runningAssessments: running.length }
			};
		});
	}

	return { attemptsCsv, json };
}

export type ExportService = ReturnType<typeof createExportService>;
export type ExportDocument = ReturnType<ExportService['json']>;
