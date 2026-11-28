/**
 * Activity grids and streaks (roadmap §8.2, §9.1, AG-025, AG-026; ADR 0010).
 *
 * A grid has seven rows (Monday … Sunday) and one column per calendar week. A period of N weeks
 * is the N week columns ending with the current week, so its first day is a Monday and its last
 * in-range day is today; later days of the current week are out of range (blank), which is
 * different from an in-range day with zero attempts. The year view uses 53 columns.
 *
 * Every grid of a dashboard is built from the same `GridLayout`, so all grids align on identical
 * dates.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import {
	addDays,
	isLocalDate,
	localDateOf,
	startOfLocalDay,
	type LocalDate
} from '../time/zoned.js';

/** Scored attempts and how many of them were correct. */
export interface Counts {
	attempts: number;
	correct: number;
}

export const ACTIVITY_PERIODS = ['4w', '12w', '1y'] as const;
export type ActivityPeriod = (typeof ACTIVITY_PERIODS)[number];
export const DEFAULT_ACTIVITY_PERIOD: ActivityPeriod = '12w';

export const PERIOD_WEEKS: Record<ActivityPeriod, number> = { '4w': 4, '12w': 12, '1y': 53 };
export const PERIOD_LABELS: Record<ActivityPeriod, string> = {
	'4w': 'Last 4 weeks',
	'12w': 'Last 12 weeks',
	'1y': 'Last year'
};

export function parseActivityPeriod(value: string | null): ActivityPeriod {
	return (ACTIVITY_PERIODS as readonly string[]).includes(value ?? '')
		? (value as ActivityPeriod)
		: DEFAULT_ACTIVITY_PERIOD;
}

/** ISO weekday of a local date: 1 = Monday … 7 = Sunday. */
export function isoWeekday(date: LocalDate): number {
	if (!isLocalDate(date)) throw new RangeError(`Invalid local date ${JSON.stringify(date)}`);
	const [year, month, day] = date.split('-').map(Number);
	const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
	return weekday === 0 ? 7 : weekday;
}

/** The Monday of the week that contains the date. */
export function startOfWeek(date: LocalDate): LocalDate {
	return addDays(date, 1 - isoWeekday(date));
}

export interface GridCell {
	date: LocalDate;
	/** False for days after `today` (blank cells); in-range days are scored, even with zero. */
	inRange: boolean;
}

export interface GridLayout {
	period: ActivityPeriod;
	/** First in-range date (a Monday). */
	start: LocalDate;
	/** Last in-range date (today). */
	end: LocalDate;
	/** `weeks[column][row]`, row 0 = Monday. */
	weeks: GridCell[][];
}

export function gridLayout(today: LocalDate, period: ActivityPeriod): GridLayout {
	const columns = PERIOD_WEEKS[period];
	const start = addDays(startOfWeek(today), -7 * (columns - 1));
	const weeks: GridCell[][] = [];
	for (let column = 0; column < columns; column++) {
		const week: GridCell[] = [];
		for (let row = 0; row < 7; row++) {
			const date = addDays(start, column * 7 + row);
			week.push({ date, inRange: date <= today });
		}
		weeks.push(week);
	}
	return { period, start, end: today, weeks };
}

/** Number of in-range days in a layout. */
export function daysInLayout(layout: GridLayout): number {
	return layout.weeks.flat().filter((cell) => cell.inRange).length;
}

/** Fixed, documented intensity buckets: 0, 1–9, 10–29, 30–59, 60+ scored attempts. */
export const ACTIVITY_BUCKETS = [
	{ level: 0, min: 0, label: '0' },
	{ level: 1, min: 1, label: '1–9' },
	{ level: 2, min: 10, label: '10–29' },
	{ level: 3, min: 30, label: '30–59' },
	{ level: 4, min: 60, label: '60+' }
] as const;

export function activityLevel(attempts: number): 0 | 1 | 2 | 3 | 4 {
	if (attempts >= 60) return 4;
	if (attempts >= 30) return 3;
	if (attempts >= 10) return 2;
	if (attempts >= 1) return 1;
	return 0;
}

/**
 * Groups ascending instants by local date in one sweep. Calls `Intl` once per distinct date
 * rather than once per instant, so years of attempts stay cheap.
 */
export function groupByLocalDate<T>(
	sorted: readonly T[],
	instantOf: (item: T) => number,
	timezone: string
): Map<LocalDate, T[]> {
	const groups = new Map<LocalDate, T[]>();
	let date: LocalDate | null = null;
	let nextStart = -Infinity;
	let current: T[] = [];
	for (const item of sorted) {
		const instant = instantOf(item);
		if (date === null || instant >= nextStart) {
			date = localDateOf(instant, timezone);
			nextStart = startOfLocalDay(addDays(date, 1), timezone);
			current = groups.get(date) ?? [];
			groups.set(date, current);
		}
		current.push(item);
	}
	return groups;
}

/**
 * Consecutive active days ending today, or ending yesterday when today has no activity yet;
 * otherwise zero (roadmap §9.1).
 */
export function currentStreak(activeDates: ReadonlySet<LocalDate>, today: LocalDate): number {
	let day = activeDates.has(today) ? today : addDays(today, -1);
	let streak = 0;
	while (activeDates.has(day)) {
		streak++;
		day = addDays(day, -1);
	}
	return streak;
}

/** Longest run of consecutive active dates. */
export function longestStreak(activeDates: Iterable<LocalDate>): number {
	const sorted = [...new Set(activeDates)].sort();
	let longest = 0;
	let run = 0;
	let previous: LocalDate | null = null;
	for (const date of sorted) {
		run = previous !== null && addDays(previous, 1) === date ? run + 1 : 1;
		longest = Math.max(longest, run);
		previous = date;
	}
	return longest;
}
