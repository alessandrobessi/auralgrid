import { describe, expect, it } from 'vitest';
import {
	addDays,
	formatDuration,
	isLocalDate,
	isValidTimezone,
	localDateOf,
	localDateRange,
	startOfLocalDay,
	timezoneOffsetMs
} from '#lib/core/time/zoned.js';

const HOUR = 3_600_000;
const utc = (iso: string) => Date.parse(iso);

describe('local dates', () => {
	it('assign instants around local midnight to the right local day', () => {
		// 22:30 UTC on 30 June is 00:30 on 1 July in Rome (CEST, UTC+2).
		expect(localDateOf(utc('2026-06-30T21:59:59.999Z'), 'Europe/Rome')).toBe('2026-06-30');
		expect(localDateOf(utc('2026-06-30T22:00:00.000Z'), 'Europe/Rome')).toBe('2026-07-01');
		expect(localDateOf(utc('2026-06-30T22:30:00Z'), 'UTC')).toBe('2026-06-30');
		// West of UTC the local date is earlier.
		expect(localDateOf(utc('2026-01-01T04:59:59Z'), 'America/New_York')).toBe('2025-12-31');
		expect(localDateOf(utc('2026-01-01T05:00:00Z'), 'America/New_York')).toBe('2026-01-01');
	});

	it('find local midnight as a UTC instant', () => {
		expect(startOfLocalDay('2026-07-01', 'Europe/Rome')).toBe(utc('2026-06-30T22:00:00Z'));
		expect(startOfLocalDay('2026-01-15', 'Europe/Rome')).toBe(utc('2026-01-14T23:00:00Z'));
		expect(startOfLocalDay('2026-01-15', 'UTC')).toBe(utc('2026-01-15T00:00:00Z'));
		expect(startOfLocalDay('2026-01-15', 'Asia/Kolkata')).toBe(utc('2026-01-14T18:30:00Z'));
		expect(startOfLocalDay('2026-01-15', 'Pacific/Chatham')).toBe(utc('2026-01-14T10:15:00Z'));
	});

	it('give 23- and 25-hour days at daylight-saving changes (Europe/Rome)', () => {
		const spring = localDateRange('2026-03-29', '2026-03-29', 'Europe/Rome');
		expect(spring.end - spring.start).toBe(23 * HOUR);
		const autumn = localDateRange('2026-10-25', '2026-10-25', 'Europe/Rome');
		expect(autumn.end - autumn.start).toBe(25 * HOUR);
		// The repeated hour (02:00–03:00 twice) belongs to the same local day.
		expect(localDateOf(utc('2026-10-25T00:30:00Z'), 'Europe/Rome')).toBe('2026-10-25');
		expect(localDateOf(utc('2026-10-25T01:30:00Z'), 'Europe/Rome')).toBe('2026-10-25');
	});

	it('give 23- and 25-hour days at daylight-saving changes (America/New_York)', () => {
		const spring = localDateRange('2026-03-08', '2026-03-08', 'America/New_York');
		expect(spring.end - spring.start).toBe(23 * HOUR);
		const autumn = localDateRange('2026-11-01', '2026-11-01', 'America/New_York');
		expect(autumn.end - autumn.start).toBe(25 * HOUR);
	});

	it('start a day at its first existing instant when midnight is skipped', () => {
		// Chile moves clocks from 00:00 to 01:00 on the first Sunday of September.
		const start = startOfLocalDay('2026-09-06', 'America/Santiago');
		expect(localDateOf(start, 'America/Santiago')).toBe('2026-09-06');
		expect(localDateOf(start - 1, 'America/Santiago')).toBe('2026-09-05');
		const day = localDateRange('2026-09-06', '2026-09-06', 'America/Santiago');
		expect(day.end - day.start).toBe(23 * HOUR);
	});

	it('cover every instant of every day exactly once (half-open ranges)', () => {
		for (const timezone of ['Europe/Rome', 'America/New_York', 'Australia/Lord_Howe', 'UTC']) {
			let date = '2026-01-01';
			for (let i = 0; i < 366; i++) {
				const next = addDays(date, 1);
				const { start, end } = localDateRange(date, date, timezone);
				expect(end, `${timezone} ${date}`).toBe(startOfLocalDay(next, timezone));
				expect(localDateOf(start, timezone)).toBe(date);
				expect(localDateOf(end - 1, timezone)).toBe(date);
				date = next;
			}
		}
	});

	it('compute offsets including half-hour zones', () => {
		expect(timezoneOffsetMs(utc('2026-01-15T12:00:00.500Z'), 'Europe/Rome')).toBe(HOUR);
		expect(timezoneOffsetMs(utc('2026-07-15T12:00:00Z'), 'Europe/Rome')).toBe(2 * HOUR);
		expect(timezoneOffsetMs(utc('2026-07-15T12:00:00Z'), 'Asia/Kolkata')).toBe(5.5 * HOUR);
	});

	it('do calendar arithmetic across months, years, and leap days', () => {
		expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
		expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
	});

	it('validate dates, ranges, and timezones', () => {
		expect(isLocalDate('2026-02-29')).toBe(false);
		expect(isLocalDate('2028-02-29')).toBe(true);
		expect(isLocalDate('2026-1-01')).toBe(false);
		expect(() => startOfLocalDay('yesterday', 'UTC')).toThrow(RangeError);
		expect(() => localDateRange('2026-02-02', '2026-02-01', 'UTC')).toThrow(RangeError);
		expect(isValidTimezone('Europe/Rome')).toBe(true);
		expect(isValidTimezone('Mars/Olympus')).toBe(false);
		expect(isValidTimezone('')).toBe(false);
	});
});

describe('formatDuration', () => {
	it('formats durations and unknown values', () => {
		expect(formatDuration(null)).toBe('—');
		expect(formatDuration(0)).toBe('0 s');
		expect(formatDuration(45_400)).toBe('45 s');
		expect(formatDuration(750_000)).toBe('12 min 30 s');
		expect(formatDuration(3_900_000)).toBe('1 h 05 min');
	});
});
