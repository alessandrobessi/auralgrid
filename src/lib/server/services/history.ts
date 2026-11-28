/**
 * Session history (roadmap §9.5, AG-022): every real session, newest first, paginated, with
 * filters for category, status, and a local date range in the profile timezone.
 *
 * Counts are derived from committed attempts in one grouped query (no stored counters).
 */

import { and, desc, eq, gte, lt, sql, type SQL } from 'drizzle-orm';
import {
	HISTORY_PAGE_SIZE,
	SESSION_STATUSES,
	type HistoryFilters,
	type HistoryPage
} from '#lib/contracts/api.js';
import { accuracy } from '#lib/core/analytics/stats.js';
import { presetName } from '#lib/core/exercises/describe.js';
import { CATEGORIES, type Category } from '#lib/core/exercises/types.js';
import { isLocalDate, localDateRange, startOfLocalDay, addDays } from '#lib/core/time/zoned.js';
import type { AppDatabase } from '../db/connection.js';
import { attempts, exerciseDefinitions, questions, sessions } from '../db/schema.js';
import { toSessionDto } from './session-mapping.js';

/** Parses filters from URL search parameters, dropping invalid values instead of failing. */
export function parseHistoryFilters(params: URLSearchParams): HistoryFilters {
	const filters: HistoryFilters = {};
	const category = params.get('category');
	if (category && (CATEGORIES as readonly string[]).includes(category)) {
		filters.category = category as Category;
	}
	const status = params.get('status');
	if (status && (SESSION_STATUSES as readonly string[]).includes(status)) {
		filters.status = status as HistoryFilters['status'];
	}
	const from = params.get('from');
	const to = params.get('to');
	if (from && isLocalDate(from)) filters.from = from;
	if (to && isLocalDate(to)) filters.to = to;
	if (filters.from && filters.to && filters.to < filters.from) {
		[filters.from, filters.to] = [filters.to, filters.from];
	}
	return filters;
}

export function parsePage(params: URLSearchParams): number {
	const page = Number(params.get('page') ?? '1');
	return Number.isInteger(page) && page >= 1 ? page : 1;
}

export function createHistoryService({ db }: { db: AppDatabase }) {
	function listSessions(
		userId: string,
		options: { filters?: HistoryFilters; page?: number; pageSize?: number; timezone: string }
	): HistoryPage {
		const filters = options.filters ?? {};
		const pageSize = options.pageSize ?? HISTORY_PAGE_SIZE;
		const conditions: SQL[] = [eq(sessions.userId, userId)];
		if (filters.category) conditions.push(eq(exerciseDefinitions.category, filters.category));
		if (filters.status) conditions.push(eq(sessions.status, filters.status));
		if (filters.from && filters.to) {
			const range = localDateRange(filters.from, filters.to, options.timezone);
			conditions.push(gte(sessions.startedAt, range.start), lt(sessions.startedAt, range.end));
		} else if (filters.from) {
			conditions.push(gte(sessions.startedAt, startOfLocalDay(filters.from, options.timezone)));
		} else if (filters.to) {
			const end = startOfLocalDay(addDays(filters.to, 1), options.timezone);
			conditions.push(lt(sessions.startedAt, end));
		}
		const where = and(...conditions);

		return db.transaction((tx) => {
			const total =
				tx
					.select({ n: sql<number>`count(*)` })
					.from(sessions)
					.innerJoin(exerciseDefinitions, eq(exerciseDefinitions.id, sessions.exerciseId))
					.where(where)
					.get()?.n ?? 0;
			const pageCount = Math.max(1, Math.ceil(total / pageSize));
			const page = Math.min(options.page ?? 1, pageCount);

			const rows = tx
				.select({
					session: sessions,
					exerciseName: exerciseDefinitions.name,
					answered: sql<number>`count(${attempts.id})`,
					correct: sql<number>`coalesce(sum(${attempts.isCorrect}), 0)`
				})
				.from(sessions)
				.innerJoin(exerciseDefinitions, eq(exerciseDefinitions.id, sessions.exerciseId))
				.leftJoin(questions, eq(questions.sessionId, sessions.id))
				.leftJoin(attempts, eq(attempts.questionId, questions.id))
				.where(where)
				.groupBy(sessions.id)
				.orderBy(desc(sessions.startedAt), desc(sessions.id))
				.limit(pageSize)
				.offset((page - 1) * pageSize)
				.all();

			return {
				items: rows.map((row) => {
					const dto = toSessionDto(row.session, row.exerciseName, row);
					return {
						...dto,
						presetName: presetName(dto.config),
						accuracy:
							dto.correctCount === null ? null : accuracy(dto.correctCount, dto.answeredCount)
					};
				}),
				filters,
				page,
				pageCount,
				total,
				timezone: options.timezone
			};
		});
	}

	return { listSessions };
}

export type HistoryService = ReturnType<typeof createHistoryService>;
