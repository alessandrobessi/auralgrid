/**
 * Dashboard activity DTOs (roadmap §8.2, AG-025 – AG-027).
 */

import type { Counts, GridLayout } from '../core/analytics/activity.js';
import type { Category } from '../core/exercises/types.js';
import type { LocalDate } from '../core/time/zoned.js';

export type { Counts };

export interface ActivityDay {
	date: LocalDate;
	overall: Counts;
	byCategory: Record<Category, Counts>;
	/** Sessions started on this local date. */
	sessions: number;
	/** Active practice time of the sessions started on this date; null when none was measured. */
	practiceMs: number | null;
}

export interface ActivityTotals {
	overall: Counts;
	byCategory: Record<Category, Counts>;
	/** Distinct local dates with at least one scored attempt. */
	activeDays: number;
	sessions: number;
	/** Sum of measured active durations; `measuredSessions` of `sessions` contributed. */
	practiceMs: number | null;
	measuredSessions: number;
}

export interface ActivitySummary {
	timezone: string;
	today: LocalDate;
	layout: GridLayout;
	/** Only dates with sessions or attempts; any other in-range date is an explicit zero. */
	days: Record<LocalDate, ActivityDay>;
	/** Totals over the in-range dates of `layout`. */
	totals: ActivityTotals;
	/** Lifetime streaks (all recorded attempts), in local days. */
	streaks: { current: number; longest: number };
	/** Lifetime scored attempts; zero means the user has never answered a question. */
	lifetimeAttempts: number;
}
