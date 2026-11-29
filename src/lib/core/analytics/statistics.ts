/**
 * Descriptive learning analytics (roadmap §9.1, §9.2, §9.4, M07; ADR 0011).
 *
 * Every function takes committed, scored attempts (`AttemptRecord`) that the server has already
 * restricted to the selected filters, and aggregates numerators and denominators. Percentages are
 * never averaged, and ratios with a zero denominator are `null`, never 0 or 1. Values are rounded
 * only for display.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { addDays, type LocalDate } from '../time/zoned.js';
import type { Category, StructureId } from '../exercises/types.js';
import { groupByLocalDate, startOfWeek } from './activity.js';
import { accuracy, median } from './stats.js';

export interface AttemptRecord {
	answeredAt: number;
	isCorrect: boolean;
	responseTimeMs: number | null;
	replayCount: number;
	category: Category;
	target: StructureId;
	selected: StructureId;
	/** Answer options offered with the question (its option exposure). */
	options: readonly StructureId[];
}

// ---------------------------------------------------------------------------------------------
// Summary metrics
// ---------------------------------------------------------------------------------------------

export interface Ratio {
	numerator: number;
	denominator: number;
	/** numerator / denominator; null when the denominator is zero. */
	value: number | null;
}

const ratio = (numerator: number, denominator: number): Ratio => ({
	numerator,
	denominator,
	value: denominator === 0 ? null : numerator / denominator
});

export interface Summary {
	attempts: number;
	correct: number;
	/** Correct / attempts over all attempts (weighted by attempt). */
	accuracy: number | null;
	/** Median of non-null response times, with its sample count. */
	medianResponseMs: number | null;
	responseSamples: number;
	/** Sum of pre-answer replays / attempts. */
	meanReplays: Ratio;
	/** Correct answers among attempts without replays / count of such attempts. */
	noReplayAccuracy: Ratio;
}

export function summarize(records: readonly AttemptRecord[]): Summary {
	let correct = 0;
	let replays = 0;
	let noReplay = 0;
	let noReplayCorrect = 0;
	const times: number[] = [];
	for (const record of records) {
		if (record.isCorrect) correct++;
		replays += record.replayCount;
		if (record.replayCount === 0) {
			noReplay++;
			if (record.isCorrect) noReplayCorrect++;
		}
		if (record.responseTimeMs !== null) times.push(record.responseTimeMs);
	}
	return {
		attempts: records.length,
		correct,
		accuracy: accuracy(correct, records.length),
		medianResponseMs: median(times),
		responseSamples: times.length,
		meanReplays: ratio(replays, records.length),
		noReplayAccuracy: ratio(noReplayCorrect, noReplay)
	};
}

/** Unweighted mean of group accuracies. Shown only to contrast with `summarize` in tests/docs. */
export function meanOfGroupAccuracies(groups: readonly AttemptRecord[][]): number | null {
	const values = groups
		.map((group) => summarize(group).accuracy)
		.filter((value): value is number => value !== null);
	return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

export interface Interval {
	low: number;
	high: number;
}

/**
 * Wilson score interval for a binomial proportion (default 95 %). `null` with no trials.
 * Approximate: repeated answers by one person are not independent (roadmap §9.4).
 */
export function wilsonInterval(successes: number, trials: number, z = 1.959964): Interval | null {
	if (trials === 0) return null;
	const p = successes / trials;
	const z2 = z * z;
	const denominator = 1 + z2 / trials;
	const centre = (p + z2 / (2 * trials)) / denominator;
	const margin = (z * Math.sqrt((p * (1 - p)) / trials + z2 / (4 * trials * trials))) / denominator;
	return { low: Math.max(0, centre - margin), high: Math.min(1, centre + margin) };
}

// ---------------------------------------------------------------------------------------------
// Time series
// ---------------------------------------------------------------------------------------------

export type Granularity = 'day' | 'week';

export interface SeriesBucket {
	/** First local date of the bucket (a Monday for weeks). */
	start: LocalDate;
	/** Last local date of the bucket that lies inside the range. */
	end: LocalDate;
	attempts: number;
	correct: number;
	/** null when the bucket has no attempts (a gap, not a zero). */
	accuracy: number | null;
	medianResponseMs: number | null;
	responseSamples: number;
	/**
	 * Daily series only: correct / attempts over the 7 days ending on this date (within the range);
	 * null when those days have no attempts.
	 */
	rolling7: number | null;
	rollingAttempts: number;
}

/** Days up to 90 use daily buckets; longer ranges use Monday-first weeks. */
export function granularityFor(from: LocalDate, to: LocalDate): Granularity {
	return addDays(from, 89) >= to ? 'day' : 'week';
}

export function timeSeries(
	records: readonly AttemptRecord[],
	options: { from: LocalDate; to: LocalDate; timezone: string; granularity: Granularity }
): SeriesBucket[] {
	const { from, to, timezone, granularity } = options;
	// One sweep over time-ordered records: one Intl call per local day, not per record.
	const sorted = records.every((r, i) => i === 0 || records[i - 1].answeredAt <= r.answeredAt)
		? records
		: [...records].sort((a, b) => a.answeredAt - b.answeredAt);
	const byDate = new Map<LocalDate, AttemptRecord[]>();
	for (const [date, list] of groupByLocalDate(sorted, (r) => r.answeredAt, timezone)) {
		if (date >= from && date <= to) byDate.set(date, list);
	}

	const buckets: SeriesBucket[] = [];
	let start = granularity === 'day' ? from : startOfWeek(from);
	while (start <= to) {
		const last = granularity === 'day' ? start : addDays(start, 6);
		const items: AttemptRecord[] = [];
		for (let date = start; date <= last; date = addDays(date, 1)) {
			if (date >= from && date <= to) items.push(...(byDate.get(date) ?? []));
		}
		const summary = summarize(items);
		const bucket: SeriesBucket = {
			start: start < from ? from : start,
			end: last > to ? to : last,
			attempts: summary.attempts,
			correct: summary.correct,
			accuracy: summary.accuracy,
			medianResponseMs: summary.medianResponseMs,
			responseSamples: summary.responseSamples,
			rolling7: null,
			rollingAttempts: 0
		};
		if (granularity === 'day') {
			let attempts = 0;
			let correct = 0;
			for (let back = 0; back < 7; back++) {
				const date = addDays(start, -back);
				if (date < from) break;
				for (const record of byDate.get(date) ?? []) {
					attempts++;
					if (record.isCorrect) correct++;
				}
			}
			bucket.rolling7 = accuracy(correct, attempts);
			bucket.rollingAttempts = attempts;
		}
		buckets.push(bucket);
		start = addDays(last, 1);
	}
	return buckets;
}

// ---------------------------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------------------------

/** Below this many attempts a skill is labelled "low data". */
export const LOW_DATA_ATTEMPTS = 10;

export interface SkillStats {
	category: Category;
	target: StructureId;
	attempts: number;
	correct: number;
	accuracy: number | null;
	interval: Interval | null;
	medianResponseMs: number | null;
	responseSamples: number;
	meanReplays: number | null;
	lowData: boolean;
}

export function skillBreakdown(records: readonly AttemptRecord[]): SkillStats[] {
	const groups = new Map<string, AttemptRecord[]>();
	for (const record of records) {
		const key = `${record.category}\u0000${record.target}`;
		let list = groups.get(key);
		if (!list) groups.set(key, (list = []));
		list.push(record);
	}
	return [...groups.values()].map((group) => {
		const summary = summarize(group);
		return {
			category: group[0].category,
			target: group[0].target,
			attempts: summary.attempts,
			correct: summary.correct,
			accuracy: summary.accuracy,
			interval: wilsonInterval(summary.correct, summary.attempts),
			medianResponseMs: summary.medianResponseMs,
			responseSamples: summary.responseSamples,
			meanReplays: summary.meanReplays.value,
			lowData: summary.attempts < LOW_DATA_ATTEMPTS
		};
	});
}

export const SKILL_SORTS = ['weakest', 'strongest', 'most-practiced'] as const;
export type SkillSort = (typeof SKILL_SORTS)[number];

/**
 * Sorts skills. Weakest/strongest order by accuracy; low-data skills go after the others, so a
 * single wrong answer never heads the "weakest" list. Ties: more attempts first, then target id.
 */
export function sortSkills(skills: readonly SkillStats[], sort: SkillSort): SkillStats[] {
	const tie = (a: SkillStats, b: SkillStats) =>
		b.attempts - a.attempts ||
		a.category.localeCompare(b.category) ||
		a.target.localeCompare(b.target);
	return [...skills].sort((a, b) => {
		if (sort === 'most-practiced') return tie(a, b);
		if (a.lowData !== b.lowData) return a.lowData ? 1 : -1;
		const difference = (a.accuracy ?? 0) - (b.accuracy ?? 0);
		return (sort === 'weakest' ? difference : -difference) || tie(a, b);
	});
}

// ---------------------------------------------------------------------------------------------
// Confusion matrix
// ---------------------------------------------------------------------------------------------

export interface ConfusionCell {
	selected: StructureId;
	count: number;
	/**
	 * Questions with this row's target that offered this answer. Zero means the pair was never
	 * possible: the cell is unobserved, not a genuine zero.
	 */
	exposures: number;
	/** count / row total; null for an empty row or an unobserved cell. */
	proportion: number | null;
}

export interface ConfusionRow {
	target: StructureId;
	total: number;
	correct: number;
	cells: ConfusionCell[];
}

export interface ConfusionMatrix {
	category: Category;
	/** Row and column order (the catalog order of every structure that appears). */
	labels: StructureId[];
	rows: ConfusionRow[];
	/** Distinct answer-option sets in the data; more than one needs interpretation. */
	optionSets: number;
	total: number;
}

/**
 * Counts of (target, selected) pairs for one category, with option exposure. Throws if records
 * of several categories are mixed: chord, scale, and interval IDs never share a matrix.
 */
export function confusionMatrix(
	records: readonly AttemptRecord[],
	category: Category,
	catalogOrder: readonly StructureId[]
): ConfusionMatrix {
	const seen = new Set<StructureId>();
	const counts = new Map<string, number>();
	const exposures = new Map<string, number>();
	const totals = new Map<StructureId, number>();
	const optionSets = new Set<string>();
	for (const record of records) {
		if (record.category !== category) {
			throw new RangeError(`A ${category} matrix cannot include ${record.category} answers`);
		}
		seen.add(record.target).add(record.selected);
		for (const option of record.options) {
			seen.add(option);
			const key = `${record.target}\u0000${option}`;
			exposures.set(key, (exposures.get(key) ?? 0) + 1);
		}
		const key = `${record.target}\u0000${record.selected}`;
		counts.set(key, (counts.get(key) ?? 0) + 1);
		totals.set(record.target, (totals.get(record.target) ?? 0) + 1);
		optionSets.add([...record.options].sort().join(','));
	}
	const rank = new Map(catalogOrder.map((id, index) => [id, index]));
	const labels = [...seen].sort(
		(a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity) || a.localeCompare(b)
	);
	// Every label gets a row; a structure that was only offered, never asked, has an empty row.
	const rows = labels.map((target) => {
		const total = totals.get(target) ?? 0;
		const cells = labels.map((selected) => {
			const key = `${target}\u0000${selected}`;
			const count = counts.get(key) ?? 0;
			// A selected answer was always offered, so exposures >= count.
			const exposed = Math.max(exposures.get(key) ?? 0, count);
			return {
				selected,
				count,
				exposures: exposed,
				proportion: exposed === 0 || total === 0 ? null : count / total
			};
		});
		return { target, total, correct: counts.get(`${target}\u0000${target}`) ?? 0, cells };
	});
	return { category, labels, rows, optionSets: optionSets.size, total: records.length };
}
