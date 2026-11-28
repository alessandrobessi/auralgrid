/**
 * Activity queries for the dashboard (roadmap §8.2, §9.1, AG-025; ADR 0010).
 *
 * Counts come from committed, scored attempts only, dated by `answered_at` in the profile
 * timezone. Day boundaries are half-open UTC intervals computed with timezone-aware arithmetic,
 * and rows are bucketed in one sweep (SQLite has no IANA timezone support). Practice time is the
 * measured active duration of the sessions started on a date.
 */

import { and, asc, eq, gte, lt } from 'drizzle-orm';
import type { ActivityDay, ActivitySummary, Counts } from '#lib/contracts/activity.js';
import {
	currentStreak,
	gridLayout,
	groupByLocalDate,
	longestStreak,
	type ActivityPeriod
} from '#lib/core/analytics/activity.js';
import { CATEGORIES, type Category } from '#lib/core/exercises/types.js';
import { localDateOf, localDateRange, type LocalDate } from '#lib/core/time/zoned.js';
import type { AppDatabase } from '../db/connection.js';
import { attempts, exerciseDefinitions, questions, sessions } from '../db/schema.js';
import { disclosedAttempts } from './scored.js';

const zero = (): Counts => ({ attempts: 0, correct: 0 });
const zeroByCategory = () =>
	Object.fromEntries(CATEGORIES.map((c) => [c, zero()])) as Record<Category, Counts>;

function emptyDay(date: LocalDate): ActivityDay {
	return {
		date,
		overall: zero(),
		byCategory: zeroByCategory(),
		sessions: 0,
		practiceMs: null
	};
}

export function createActivityService({
	db,
	now = Date.now
}: {
	db: AppDatabase;
	now?: () => number;
}) {
	function getActivity(
		userId: string,
		options: { timezone: string; period: ActivityPeriod }
	): ActivitySummary {
		const { timezone } = options;
		const today = localDateOf(now(), timezone);
		const layout = gridLayout(today, options.period);
		const range = localDateRange(layout.start, layout.end, timezone);

		return db.transaction((tx) => {
			const attemptRows = tx
				.select({
					answeredAt: attempts.answeredAt,
					isCorrect: attempts.isCorrect,
					category: exerciseDefinitions.category
				})
				.from(attempts)
				.innerJoin(questions, eq(questions.id, attempts.questionId))
				.innerJoin(sessions, eq(sessions.id, questions.sessionId))
				.innerJoin(exerciseDefinitions, eq(exerciseDefinitions.id, sessions.exerciseId))
				.where(
					and(
						eq(sessions.userId, userId),
						disclosedAttempts,
						gte(attempts.answeredAt, range.start),
						lt(attempts.answeredAt, range.end)
					)
				)
				.orderBy(asc(attempts.answeredAt))
				.all();

			const sessionRows = tx
				.select({ startedAt: sessions.startedAt, activeMs: sessions.activeDurationMs })
				.from(sessions)
				.where(
					and(
						eq(sessions.userId, userId),
						gte(sessions.startedAt, range.start),
						lt(sessions.startedAt, range.end)
					)
				)
				.orderBy(asc(sessions.startedAt))
				.all();

			// Lifetime active dates, for streaks. One column per attempt; grouped in one sweep.
			const lifetimeRows = tx
				.select({ answeredAt: attempts.answeredAt })
				.from(attempts)
				.innerJoin(questions, eq(questions.id, attempts.questionId))
				.innerJoin(sessions, eq(sessions.id, questions.sessionId))
				.where(and(eq(sessions.userId, userId), disclosedAttempts))
				.orderBy(asc(attempts.answeredAt))
				.all();

			const days: Record<LocalDate, ActivityDay> = {};
			const dayOf = (date: LocalDate) => (days[date] ??= emptyDay(date));
			const totals: ActivitySummary['totals'] = {
				overall: zero(),
				byCategory: zeroByCategory(),
				activeDays: 0,
				sessions: sessionRows.length,
				practiceMs: null,
				measuredSessions: 0
			};

			for (const [date, rows] of groupByLocalDate(attemptRows, (r) => r.answeredAt, timezone)) {
				const day = dayOf(date);
				for (const row of rows) {
					const category = row.category as Category;
					const correct = row.isCorrect ? 1 : 0;
					for (const counts of [
						day.overall,
						day.byCategory[category],
						totals.overall,
						totals.byCategory[category]
					]) {
						counts.attempts++;
						counts.correct += correct;
					}
				}
				totals.activeDays++;
			}

			for (const [date, rows] of groupByLocalDate(sessionRows, (r) => r.startedAt, timezone)) {
				const day = dayOf(date);
				day.sessions += rows.length;
				for (const row of rows) {
					if (row.activeMs === null) continue;
					day.practiceMs = (day.practiceMs ?? 0) + row.activeMs;
					totals.practiceMs = (totals.practiceMs ?? 0) + row.activeMs;
					totals.measuredSessions++;
				}
			}

			const activeDates = new Set(
				groupByLocalDate(lifetimeRows, (r) => r.answeredAt, timezone).keys()
			);

			return {
				timezone,
				today,
				layout,
				days,
				totals,
				streaks: {
					current: currentStreak(activeDates, today),
					longest: longestStreak(activeDates)
				},
				lifetimeAttempts: lifetimeRows.length
			};
		});
	}

	return { getActivity };
}

export type ActivityService = ReturnType<typeof createActivityService>;
