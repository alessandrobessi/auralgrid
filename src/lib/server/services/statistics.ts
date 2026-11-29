/**
 * Statistics service (roadmap §9.1, §9.2, AG-029 – AG-032; ADR 0011).
 *
 * Reads committed, scored attempts in the selected local date range, applies the filters, and
 * hands the records to the pure functions of `#lib/core/analytics/statistics`. The date range is
 * a half-open UTC interval derived from local dates in the profile timezone.
 */

import { and, asc, eq, gte, inArray, lt, min, sql } from 'drizzle-orm';
import {
	CUSTOM_CONFIGURATION,
	DEFAULT_STATISTICS_RANGE,
	STATISTICS_RANGES,
	type FilterOption,
	type StatisticsFilters,
	type StatisticsRange,
	type StatisticsResult
} from '#lib/contracts/statistics.js';
import {
	SKILL_SORTS,
	confusionMatrix,
	granularityFor,
	skillBreakdown,
	sortSkills,
	summarize,
	timeSeries,
	type AttemptRecord,
	type SkillSort
} from '#lib/core/analytics/statistics.js';
import { presetName, structureOrder } from '#lib/core/exercises/describe.js';
import { listExercises } from '#lib/core/exercises/registry.js';
import {
	CATEGORIES,
	type Category,
	type ExerciseConfig,
	type TrainingMode
} from '#lib/core/exercises/types.js';
import { addDays, localDateOf, localDateRange, type LocalDate } from '#lib/core/time/zoned.js';
import type { AppDatabase } from '../db/connection.js';
import { attempts, exerciseDefinitions, questions, sessions } from '../db/schema.js';
import { disclosedAttempts } from './scored.js';

const MODES: readonly TrainingMode[] = ['practice', 'assessment', 'adaptive'];
const RANGE_DAYS: Record<Exclude<StatisticsRange, 'all'>, number> = {
	'7d': 7,
	'30d': 30,
	'90d': 90,
	'365d': 365
};

/** Parses filters from URL search parameters, dropping invalid values instead of failing. */
export function parseStatisticsFilters(params: URLSearchParams): StatisticsFilters {
	const range = params.get('range');
	const filters: StatisticsFilters = {
		range: (STATISTICS_RANGES as readonly string[]).includes(range ?? '')
			? (range as StatisticsRange)
			: DEFAULT_STATISTICS_RANGE
	};
	const category = params.get('category');
	if ((CATEGORIES as readonly string[]).includes(category ?? '')) {
		filters.category = category as Category;
	}
	const mode = params.get('mode');
	if ((MODES as readonly string[]).includes(mode ?? '')) filters.mode = mode as TrainingMode;
	const configuration = params.get('configuration');
	if (configuration && /^[a-z0-9-]+(@\d+)?$/.test(configuration)) {
		filters.configuration = configuration;
	}
	const playback = params.get('playback');
	if (playback && /^[a-z-]+$/.test(playback)) filters.playback = playback;
	return filters;
}

export function parseSkillSort(value: string | null): SkillSort {
	return (SKILL_SORTS as readonly string[]).includes(value ?? '')
		? (value as SkillSort)
		: 'weakest';
}

interface FilterableRecord {
	record: AttemptRecord;
	mode: TrainingMode;
	configuration: string;
	playback: string;
}

function optionList(
	items: readonly FilterableRecord[],
	key: (item: FilterableRecord) => string,
	label: (id: string) => string
): FilterOption[] {
	const counts = new Map<string, number>();
	for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
	return [...counts]
		.map(([id, attempts]) => ({ id, label: label(id), attempts }))
		.sort((a, b) => a.label.localeCompare(b.label));
}

function configurationLabel(id: string): string {
	if (id === CUSTOM_CONFIGURATION) return 'Custom configuration';
	const [preset, version] = id.split('@');
	const name = presetName({ presetId: preset }) ?? preset;
	return version ? `${name} (v${version})` : name;
}

function playbackLabel(id: string): string {
	for (const exercise of listExercises()) {
		const mode = exercise.playbackModes.find((m) => m.id === id);
		if (mode) return mode.label;
	}
	return id;
}

export function createStatisticsService({
	db,
	now = Date.now
}: {
	db: AppDatabase;
	now?: () => number;
}) {
	function firstAttemptDate(userId: string, timezone: string): LocalDate | null {
		const row = db
			.select({ first: min(attempts.answeredAt) })
			.from(attempts)
			.innerJoin(questions, eq(questions.id, attempts.questionId))
			.innerJoin(sessions, eq(sessions.id, questions.sessionId))
			.where(and(eq(sessions.userId, userId), disclosedAttempts))
			.get();
		return row?.first == null ? null : localDateOf(row.first, timezone);
	}

	/** All reads run in one transaction, so every number comes from the same snapshot. */
	function getStatistics(
		userId: string,
		options: { timezone: string; filters: StatisticsFilters; sort?: SkillSort }
	): StatisticsResult {
		return db.transaction(() => compute(userId, options));
	}

	function compute(
		userId: string,
		options: { timezone: string; filters: StatisticsFilters; sort?: SkillSort }
	): StatisticsResult {
		const { timezone, filters } = options;
		const today = localDateOf(now(), timezone);
		const from =
			filters.range === 'all'
				? (firstAttemptDate(userId, timezone) ?? today)
				: addDays(today, 1 - RANGE_DAYS[filters.range]);
		const range = localDateRange(from, today, timezone);

		const conditions = [
			eq(sessions.userId, userId),
			disclosedAttempts,
			gte(attempts.answeredAt, range.start),
			lt(attempts.answeredAt, range.end)
		];
		if (filters.category) conditions.push(eq(exerciseDefinitions.category, filters.category));

		// Per-row columns only; session configurations are read once per session below. Option
		// sets are needed only for the confusion matrix, i.e. with a category filter.
		const withOptions = Boolean(filters.category);
		const rows = db
			.select({
				answeredAt: attempts.answeredAt,
				isCorrect: attempts.isCorrect,
				responseTimeMs: attempts.responseTimeMs,
				replayCount: attempts.replayCount,
				selected: attempts.selectedAnswerId,
				target: questions.targetId,
				optionsJson: withOptions ? questions.optionsJson : sql<string>`''`,
				sessionId: sessions.id,
				mode: sessions.mode,
				category: exerciseDefinitions.category
			})
			.from(attempts)
			.innerJoin(questions, eq(questions.id, attempts.questionId))
			.innerJoin(sessions, eq(sessions.id, questions.sessionId))
			.innerJoin(exerciseDefinitions, eq(exerciseDefinitions.id, sessions.exerciseId))
			.where(and(...conditions))
			.orderBy(asc(attempts.answeredAt))
			.all();

		const configs = new Map<string, ExerciseConfig>();
		const sessionIds = [...new Set(rows.map((row) => row.sessionId))];
		for (let i = 0; i < sessionIds.length; i += 500) {
			for (const session of db
				.select({ id: sessions.id, configJson: sessions.configJson })
				.from(sessions)
				.where(inArray(sessions.id, sessionIds.slice(i, i + 500)))
				.all()) {
				configs.set(session.id, JSON.parse(session.configJson) as ExerciseConfig);
			}
		}
		const optionSets = new Map<string, string[]>();
		const noOptions: string[] = [];
		const all: FilterableRecord[] = rows.map((row) => {
			const config = configs.get(row.sessionId)!;
			// Option sets repeat (one per answer pool): parse each distinct JSON string once.
			let offered = withOptions ? optionSets.get(row.optionsJson) : noOptions;
			if (!offered) {
				offered = (JSON.parse(row.optionsJson) as { id: string }[]).map((option) => option.id);
				optionSets.set(row.optionsJson, offered);
			}
			return {
				record: {
					answeredAt: row.answeredAt,
					isCorrect: row.isCorrect,
					responseTimeMs: row.responseTimeMs,
					replayCount: row.replayCount,
					category: row.category as Category,
					target: row.target,
					selected: row.selected,
					options: offered
				},
				mode: row.mode as TrainingMode,
				configuration: config.presetId ?? CUSTOM_CONFIGURATION,
				playback: config.playback
			};
		});

		const selected = all.filter(
			(item) =>
				(!filters.mode || item.mode === filters.mode) &&
				(!filters.configuration || item.configuration === filters.configuration) &&
				(!filters.playback || item.playback === filters.playback)
		);
		const records = selected.map((item) => item.record);
		const sort = options.sort ?? 'weakest';
		const granularity = granularityFor(from, today);
		const category = filters.category;

		return {
			timezone,
			today,
			filters,
			from,
			to: today,
			options: {
				modes: optionList(
					all,
					(i) => i.mode,
					(id) => id[0].toUpperCase() + id.slice(1)
				),
				configurations: optionList(all, (i) => i.configuration, configurationLabel),
				playbacks: optionList(all, (i) => i.playback, playbackLabel)
			},
			summary: summarize(records),
			byCategory: Object.fromEntries(
				CATEGORIES.map((c) => [c, summarize(records.filter((r) => r.category === c))])
			) as Record<Category, ReturnType<typeof summarize>>,
			granularity,
			series: timeSeries(records, { from, to: today, timezone, granularity }),
			skills: sortSkills(skillBreakdown(records), sort),
			sort,
			confusion: category ? confusionMatrix(records, category, structureOrder(category)) : null
		};
	}

	return { getStatistics };
}

export type StatisticsService = ReturnType<typeof createStatisticsService>;
