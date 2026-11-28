import { describe, expect, it } from 'vitest';
import {
	ACTIVITY_BUCKETS,
	activityLevel,
	currentStreak,
	daysInLayout,
	gridLayout,
	groupByLocalDate,
	isoWeekday,
	longestStreak,
	parseActivityPeriod,
	startOfWeek
} from '#lib/core/analytics/activity.js';
import { describeCounts, formatLongDate } from '#lib/core/analytics/labels.js';
import { addDays } from '#lib/core/time/zoned.js';

describe('weeks', () => {
	it('numbers weekdays from Monday (1) to Sunday (7)', () => {
		expect(isoWeekday('2026-11-23')).toBe(1);
		expect(isoWeekday('2026-11-28')).toBe(6);
		expect(isoWeekday('2026-11-29')).toBe(7);
		expect(startOfWeek('2026-11-29')).toBe('2026-11-23');
		expect(startOfWeek('2026-11-23')).toBe('2026-11-23');
		// Across a year boundary: Thursday 1 January 2026 belongs to the week of 29 December.
		expect(startOfWeek('2026-01-01')).toBe('2025-12-29');
	});
});

describe('grid layout (AG-026)', () => {
	it('has seven Monday-first rows and one column per week, ending with the current week', () => {
		const layout = gridLayout('2026-11-28', '12w');
		expect(layout.weeks).toHaveLength(12);
		expect(layout.start).toBe('2026-09-07');
		expect(isoWeekday(layout.start)).toBe(1);
		expect(layout.end).toBe('2026-11-28');
		for (const week of layout.weeks) {
			expect(week).toHaveLength(7);
			expect(week.map((cell) => isoWeekday(cell.date))).toEqual([1, 2, 3, 4, 5, 6, 7]);
		}
		// Consecutive dates, column by column.
		const dates = layout.weeks.flat().map((cell) => cell.date);
		dates.forEach((date, i) => i > 0 && expect(date).toBe(addDays(dates[i - 1], 1)));
		// Saturday is today; only Sunday is out of range (blank, not zero).
		const last = layout.weeks.at(-1)!;
		expect(last.map((cell) => cell.inRange)).toEqual([true, true, true, true, true, true, false]);
		expect(daysInLayout(layout)).toBe(11 * 7 + 6);
	});

	it('supports 4-week and 53-column year periods', () => {
		expect(gridLayout('2026-11-28', '4w').weeks).toHaveLength(4);
		const year = gridLayout('2026-11-28', '1y');
		expect(year.weeks).toHaveLength(53);
		expect(year.start).toBe('2025-11-24');
	});

	it('handles a Monday (a single in-range day in the last column) and a Sunday', () => {
		const monday = gridLayout('2026-11-23', '4w');
		expect(monday.weeks.at(-1)!.filter((cell) => cell.inRange)).toHaveLength(1);
		const sunday = gridLayout('2026-11-29', '4w');
		expect(sunday.weeks.at(-1)!.every((cell) => cell.inRange)).toBe(true);
		expect(daysInLayout(sunday)).toBe(28);
	});

	it('includes 29 February in a leap year and skips it otherwise', () => {
		const leap = gridLayout('2028-03-05', '4w')
			.weeks.flat()
			.map((cell) => cell.date);
		expect(leap).toContain('2028-02-29');
		expect(leap[leap.indexOf('2028-02-29') + 1]).toBe('2028-03-01');
		expect(isoWeekday('2028-02-29')).toBe(2);
		const common = gridLayout('2027-03-07', '4w')
			.weeks.flat()
			.map((cell) => cell.date);
		expect(common).not.toContain('2027-02-29');
		expect(common[common.indexOf('2027-02-28') + 1]).toBe('2027-03-01');
	});

	it('spans a year boundary without gaps', () => {
		const layout = gridLayout('2027-01-03', '4w');
		const dates = layout.weeks.flat().map((cell) => cell.date);
		expect(dates).toContain('2026-12-31');
		expect(dates[dates.indexOf('2026-12-31') + 1]).toBe('2027-01-01');
		expect(layout.weeks.at(-1)![0].date).toBe('2026-12-28');
	});

	it('gives every grid of a dashboard identical dates', () => {
		const a = gridLayout('2026-03-29', '12w');
		const b = gridLayout('2026-03-29', '12w');
		expect(a).toEqual(b);
	});

	it('parses the period, defaulting to 12 weeks', () => {
		expect(parseActivityPeriod('4w')).toBe('4w');
		expect(parseActivityPeriod('1y')).toBe('1y');
		expect(parseActivityPeriod(null)).toBe('12w');
		expect(parseActivityPeriod('2y')).toBe('12w');
	});
});

describe('buckets', () => {
	it('uses the fixed buckets 0, 1–9, 10–29, 30–59, 60+', () => {
		const cases: [number, number][] = [
			[0, 0],
			[1, 1],
			[9, 1],
			[10, 2],
			[29, 2],
			[30, 3],
			[59, 3],
			[60, 4],
			[500, 4]
		];
		for (const [attempts, level] of cases)
			expect(activityLevel(attempts), `${attempts}`).toBe(level);
		expect(ACTIVITY_BUCKETS.map((b) => b.label)).toEqual(['0', '1–9', '10–29', '30–59', '60+']);
		for (const bucket of ACTIVITY_BUCKETS) expect(activityLevel(bucket.min)).toBe(bucket.level);
	});
});

describe('streaks (AG-025)', () => {
	const dates = (...list: string[]) => new Set(list);

	it('counts consecutive days ending today, or yesterday when today has no activity yet', () => {
		expect(currentStreak(dates('2026-11-26', '2026-11-27', '2026-11-28'), '2026-11-28')).toBe(3);
		expect(currentStreak(dates('2026-11-26', '2026-11-27'), '2026-11-28')).toBe(2);
		expect(currentStreak(dates('2026-11-26'), '2026-11-28')).toBe(0);
		expect(currentStreak(dates(), '2026-11-28')).toBe(0);
		// Across a month and a leap day.
		expect(currentStreak(dates('2028-02-28', '2028-02-29', '2028-03-01'), '2028-03-01')).toBe(3);
	});

	it('finds the longest run of consecutive dates', () => {
		expect(longestStreak([])).toBe(0);
		expect(longestStreak(['2026-01-05'])).toBe(1);
		expect(
			longestStreak([
				'2026-01-01',
				'2026-01-02',
				'2026-01-04',
				'2026-01-05',
				'2026-01-06',
				'2026-01-05'
			])
		).toBe(3);
		expect(longestStreak(['2026-12-31', '2027-01-01', '2026-12-30'])).toBe(3);
	});
});

describe('groupByLocalDate', () => {
	it('groups instants by local date in the timezone, across a DST change', () => {
		const instants = [
			'2026-03-28T22:59:59Z', // 23:59:59 CET on 28 March
			'2026-03-28T23:00:00Z', // 00:00 CET on 29 March (the 23-hour day)
			'2026-03-29T21:59:59Z', // 23:59:59 CEST, still 29 March
			'2026-03-29T22:00:00Z' // 00:00 CEST on 30 March
		].map((iso) => Date.parse(iso));
		const groups = groupByLocalDate(instants, (t) => t, 'Europe/Rome');
		expect([...groups].map(([date, items]) => [date, items.length])).toEqual([
			['2026-03-28', 1],
			['2026-03-29', 2],
			['2026-03-30', 1]
		]);
		expect(groupByLocalDate([], (t: number) => t, 'UTC').size).toBe(0);
	});
});

describe('labels', () => {
	it('describes dates and counts without relying on colour', () => {
		expect(formatLongDate('2028-02-29')).toMatch(/^Tuesday,? 29 February 2028$/);
		expect(describeCounts({ attempts: 0, correct: 0 })).toBe('No answers');
		expect(describeCounts({ attempts: 1, correct: 1 })).toBe('1 answer, 1 correct (100%)');
		expect(describeCounts({ attempts: 12, correct: 9 })).toBe('12 answers, 9 correct (75%)');
	});
});
