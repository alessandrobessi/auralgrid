/**
 * Timezone-aware calendar dates (roadmap §6.1, §9.1, AG-021).
 *
 * Instants are UTC Unix milliseconds. A local date is a `YYYY-MM-DD` string in an IANA timezone.
 * A local day is the half-open UTC interval `[start of the day, start of the next day)`, so days
 * that contain a daylight-saving change last 23 or 25 hours, and a day whose midnight does not
 * exist (e.g. America/Santiago in September) starts at its first existing instant.
 *
 * Uses only `Intl` (no dependencies). Pure module: no Svelte, audio, database, or browser imports.
 */

export type LocalDate = string;

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

/** True when the timezone is a valid IANA name for this runtime. */
export function isValidTimezone(timezone: string): boolean {
	if (timezone.trim() === '') return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: timezone });
		return true;
	} catch {
		return false;
	}
}

function formatter(timezone: string): Intl.DateTimeFormat {
	let cached = formatters.get(timezone);
	if (!cached) {
		cached = new Intl.DateTimeFormat('en-US', {
			timeZone: timezone,
			hourCycle: 'h23',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit'
		});
		formatters.set(timezone, cached);
	}
	return cached;
}

interface WallClock {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	second: number;
}

function wallClock(instant: number, timezone: string): WallClock {
	const values: Record<string, number> = {};
	for (const part of formatter(timezone).formatToParts(new Date(instant))) {
		if (part.type !== 'literal') values[part.type] = Number(part.value);
	}
	return {
		year: values.year,
		month: values.month,
		day: values.day,
		hour: values.hour % 24,
		minute: values.minute,
		second: values.second
	};
}

/** Offset of the timezone from UTC at an instant, in milliseconds (e.g. +3 600 000 for CET). */
export function timezoneOffsetMs(instant: number, timezone: string): number {
	const wall = wallClock(instant, timezone);
	const wholeSecond = instant - (((instant % 1000) + 1000) % 1000);
	const wallAsUtc = Date.UTC(
		wall.year,
		wall.month - 1,
		wall.day,
		wall.hour,
		wall.minute,
		wall.second
	);
	return wallAsUtc - wholeSecond;
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** The local calendar date of an instant. */
export function localDateOf(instant: number, timezone: string): LocalDate {
	const { year, month, day } = wallClock(instant, timezone);
	return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function isLocalDate(value: string): value is LocalDate {
	const match = LOCAL_DATE.exec(value);
	if (!match) return false;
	const [year, month, day] = match.slice(1).map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
	);
}

function assertLocalDate(value: string): [number, number, number] {
	if (!isLocalDate(value)) throw new RangeError(`Invalid local date ${JSON.stringify(value)}`);
	return value.split('-').map(Number) as [number, number, number];
}

/** Calendar arithmetic on local dates (independent of any timezone). */
export function addDays(date: LocalDate, days: number): LocalDate {
	const [year, month, day] = assertLocalDate(date);
	const shifted = new Date(Date.UTC(year, month - 1, day) + days * DAY_MS);
	return `${pad(shifted.getUTCFullYear(), 4)}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** The first instant (UTC ms) of a local date in a timezone. */
export function startOfLocalDay(date: LocalDate, timezone: string): number {
	const [year, month, day] = assertLocalDate(date);
	const wallMidnight = Date.UTC(year, month - 1, day);
	// Two passes find the instant whose offset is consistent with the wall time.
	let candidate = wallMidnight - timezoneOffsetMs(wallMidnight, timezone);
	candidate = wallMidnight - timezoneOffsetMs(candidate, timezone);
	if (localDateOf(candidate, timezone) === date && localDateOf(candidate - 1, timezone) < date) {
		return candidate;
	}
	// Midnight does not exist (a daylight-saving gap at midnight) or the estimate landed on the
	// wrong side of a transition: search for the first instant of the date. Offsets change by at
	// most a few hours, so the day starts within ±6 hours of the estimate.
	let low = candidate - 6 * 3_600_000;
	let high = candidate + 6 * 3_600_000;
	while (high - low > 1) {
		const middle = Math.floor((low + high) / 2);
		if (localDateOf(middle, timezone) >= date) high = middle;
		else low = middle;
	}
	return high;
}

export interface InstantRange {
	/** Inclusive start (UTC ms). */
	start: number;
	/** Exclusive end (UTC ms). */
	end: number;
}

/** Half-open UTC range covering the local dates `from` to `to`, both inclusive. */
export function localDateRange(from: LocalDate, to: LocalDate, timezone: string): InstantRange {
	if (to < from) throw new RangeError(`The range ends (${to}) before it starts (${from})`);
	return { start: startOfLocalDay(from, timezone), end: startOfLocalDay(addDays(to, 1), timezone) };
}

/** Formats an instant for display in the profile timezone, e.g. "27 Nov 2026, 14:05". */
export function formatDateTime(instant: number, timezone: string, locale = 'en-GB'): string {
	return new Intl.DateTimeFormat(locale, {
		timeZone: timezone,
		dateStyle: 'medium',
		timeStyle: 'short'
	}).format(new Date(instant));
}

/** Formats a duration in ms as "1 h 05 min", "12 min 30 s", or "45 s"; null → em dash. */
export function formatDuration(ms: number | null): string {
	if (ms === null) return '—';
	const totalSeconds = Math.round(ms / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	if (hours > 0) return `${hours} h ${pad(minutes)} min`;
	if (minutes > 0) return `${minutes} min ${pad(seconds)} s`;
	return `${seconds} s`;
}
