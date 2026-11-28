/**
 * Display text for activity data, shared by the grid, its detail panel, and tests.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import type { Counts } from './activity.js';
import type { LocalDate } from '../time/zoned.js';
import { accuracy, formatPercent } from './stats.js';

const longDate = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'UTC',
	weekday: 'long',
	day: 'numeric',
	month: 'long',
	year: 'numeric'
});
const shortMonth = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short' });
const dayMonth = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'UTC',
	day: 'numeric',
	month: 'short'
});

/** A local date as a calendar date (no timezone shift): `Date` at UTC midnight. */
function calendar(date: LocalDate): Date {
	const [year, month, day] = date.split('-').map(Number);
	return new Date(Date.UTC(year, month - 1, day));
}

/** "Tuesday, 3 November 2026". */
export const formatLongDate = (date: LocalDate) => longDate.format(calendar(date));
/** "Nov". */
export const formatMonth = (date: LocalDate) => shortMonth.format(calendar(date));
/** "3 Nov". */
export const formatDayMonth = (date: LocalDate) => dayMonth.format(calendar(date));

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
	return `${count.toLocaleString('en-GB')} ${count === 1 ? singular : pluralForm}`;
}

/** "12 answers, 9 correct (75%)" or "No answers". */
export function describeCounts(counts: Counts): string {
	if (counts.attempts === 0) return 'No answers';
	const percent = formatPercent(accuracy(counts.correct, counts.attempts));
	return `${plural(counts.attempts, 'answer')}, ${counts.correct.toLocaleString('en-GB')} correct (${percent})`;
}
