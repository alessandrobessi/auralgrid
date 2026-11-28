/**
 * Hand-calculated fixtures for the statistics module (AG-029 – AG-032).
 */

import { describe, expect, it } from 'vitest';
import {
	confusionMatrix,
	granularityFor,
	meanOfGroupAccuracies,
	skillBreakdown,
	sortSkills,
	summarize,
	timeSeries,
	wilsonInterval,
	type AttemptRecord
} from '#lib/core/analytics/statistics.js';

const at = (iso: string) => Date.parse(iso);

function record(overrides: Partial<AttemptRecord> = {}): AttemptRecord {
	return {
		answeredAt: at('2026-11-20T10:00:00Z'),
		isCorrect: true,
		responseTimeMs: 1000,
		replayCount: 0,
		category: 'interval',
		target: 'P5',
		selected: 'P5',
		options: ['P4', 'P5'],
		...overrides
	};
}

describe('summary metrics (AG-029)', () => {
	it('uses the documented numerators and denominators', () => {
		const records = [
			record({ isCorrect: true, responseTimeMs: 1000, replayCount: 0 }),
			record({ isCorrect: false, responseTimeMs: null, replayCount: 2 }),
			record({ isCorrect: true, responseTimeMs: 3000, replayCount: 0 }),
			record({ isCorrect: true, responseTimeMs: 2000, replayCount: 1 }),
			record({ isCorrect: false, responseTimeMs: null, replayCount: 0 })
		];
		expect(summarize(records)).toEqual({
			attempts: 5,
			correct: 3,
			accuracy: 3 / 5,
			// Median of the 3 non-null times only; nulls are not zeros.
			medianResponseMs: 2000,
			responseSamples: 3,
			meanReplays: { numerator: 3, denominator: 5, value: 3 / 5 },
			// Attempts without replays: #1 (correct), #3 (correct), #5 (wrong).
			noReplayAccuracy: { numerator: 2, denominator: 3, value: 2 / 3 }
		});
	});

	it('returns null, never 0 or 100 %, for empty denominators', () => {
		expect(summarize([])).toEqual({
			attempts: 0,
			correct: 0,
			accuracy: null,
			medianResponseMs: null,
			responseSamples: 0,
			meanReplays: { numerator: 0, denominator: 0, value: null },
			noReplayAccuracy: { numerator: 0, denominator: 0, value: null }
		});
		const allReplayed = summarize([record({ replayCount: 1, responseTimeMs: null })]);
		expect(allReplayed.noReplayAccuracy.value).toBeNull();
		expect(allReplayed.medianResponseMs).toBeNull();
	});

	it('weights accuracy by attempts instead of averaging group percentages', () => {
		const small = [record({ isCorrect: true })];
		const large = [
			record({ isCorrect: true }),
			...Array.from({ length: 8 }, () => record({ isCorrect: false }))
		];
		// Weighted: 2 correct of 10 = 20 %. Unweighted mean of 100 % and 11.1 % = 55.6 %.
		expect(summarize([...small, ...large]).accuracy).toBe(0.2);
		expect(meanOfGroupAccuracies([small, large])).toBeCloseTo((1 + 1 / 9) / 2, 10);
		expect(meanOfGroupAccuracies([[], []])).toBeNull();
	});
});

describe('Wilson interval (AG-032)', () => {
	it('matches published values', () => {
		// 8 / 10 at 95 %: [0.4902, 0.9433].
		const interval = wilsonInterval(8, 10)!;
		expect(interval.low).toBeCloseTo(0.4902, 4);
		expect(interval.high).toBeCloseTo(0.9433, 4);
		// 0 / 5 stays within [0, 1] and is not a point estimate.
		const zero = wilsonInterval(0, 5)!;
		expect(zero.low).toBe(0);
		expect(zero.high).toBeCloseTo(0.4345, 4);
		expect(wilsonInterval(5, 5)!.high).toBe(1);
		expect(wilsonInterval(0, 0)).toBeNull();
	});
});

describe('time series (AG-030)', () => {
	const timezone = 'Europe/Rome';
	const records = [
		// 23:30 UTC on 9 Nov is 00:30 on 10 Nov in Rome.
		record({ answeredAt: at('2026-11-09T23:30:00Z'), isCorrect: true }),
		record({ answeredAt: at('2026-11-10T08:00:00Z'), isCorrect: false, responseTimeMs: 3000 }),
		record({ answeredAt: at('2026-11-12T08:00:00Z'), isCorrect: true, responseTimeMs: null }),
		// Outside the range.
		record({ answeredAt: at('2026-11-08T12:00:00Z'), isCorrect: false }),
		record({ answeredAt: at('2026-11-20T12:00:00Z'), isCorrect: false })
	];

	it('has one bucket per day with gaps (null) for days without answers', () => {
		const series = timeSeries(records, {
			from: '2026-11-09',
			to: '2026-11-13',
			timezone,
			granularity: 'day'
		});
		expect(series.map((b) => b.start)).toEqual([
			'2026-11-09',
			'2026-11-10',
			'2026-11-11',
			'2026-11-12',
			'2026-11-13'
		]);
		expect(series.map((b) => b.attempts)).toEqual([0, 2, 0, 1, 0]);
		expect(series.map((b) => b.accuracy)).toEqual([null, 0.5, null, 1, null]);
		expect(series.map((b) => b.medianResponseMs)).toEqual([null, 2000, null, null, null]);
		expect(series.map((b) => b.responseSamples)).toEqual([0, 2, 0, 0, 0]);
		// Rolling 7-day accuracy within the range: sums, not averages of daily values.
		expect(series.map((b) => b.rolling7)).toEqual([null, 0.5, 0.5, 2 / 3, 2 / 3]);
		expect(series.map((b) => b.rollingAttempts)).toEqual([0, 2, 2, 3, 3]);
	});

	it('drops the oldest day from the rolling window after 7 days', () => {
		const series = timeSeries(
			[
				record({ answeredAt: at('2026-11-01T10:00:00Z'), isCorrect: false }),
				record({ answeredAt: at('2026-11-07T10:00:00Z'), isCorrect: true })
			],
			{ from: '2026-11-01', to: '2026-11-08', timezone, granularity: 'day' }
		);
		expect(series.at(-2)!.rolling7).toBe(0.5); // 1–7 Nov
		expect(series.at(-1)!.rolling7).toBe(1); // 2–8 Nov
	});

	it('uses Monday weeks clipped to the range for long periods', () => {
		expect(granularityFor('2026-08-01', '2026-10-29')).toBe('day'); // 90 days
		expect(granularityFor('2026-08-01', '2026-10-30')).toBe('week'); // 91 days
		const weeks = timeSeries(records, {
			from: '2026-11-04',
			to: '2026-11-19',
			timezone,
			granularity: 'week'
		});
		expect(weeks.map((b) => [b.start, b.end])).toEqual([
			['2026-11-04', '2026-11-08'],
			['2026-11-09', '2026-11-15'],
			['2026-11-16', '2026-11-19']
		]);
		expect(weeks.map((b) => b.attempts)).toEqual([1, 3, 0]);
		expect(weeks[1].accuracy).toBe(2 / 3);
		expect(weeks.every((b) => b.rolling7 === null)).toBe(true);
	});
});

describe('skills (AG-032)', () => {
	const many = (
		target: string,
		correct: number,
		wrong: number,
		category: AttemptRecord['category'] = 'chord'
	) => [
		...Array.from({ length: correct }, () => record({ category, target, selected: target })),
		...Array.from({ length: wrong }, () =>
			record({ category, target, selected: 'other', isCorrect: false, replayCount: 1 })
		)
	];

	it('computes per-target statistics with sample counts and labels low data', () => {
		const skills = skillBreakdown([...many('maj', 9, 3), ...many('min', 1, 1)]);
		const major = skills.find((s) => s.target === 'maj')!;
		expect(major).toMatchObject({ attempts: 12, correct: 9, accuracy: 0.75, lowData: false });
		expect(major.meanReplays).toBe(3 / 12);
		expect(major.interval!.low).toBeLessThan(0.75);
		expect(skills.find((s) => s.target === 'min')).toMatchObject({ attempts: 2, lowData: true });
	});

	it('sorts by weakest, strongest, or most practised, with low-data skills last', () => {
		const skills = skillBreakdown([
			...many('maj', 9, 1), // 90 %, 10
			...many('min', 6, 6), // 50 %, 12
			...many('dim', 0, 2), // 0 %, 2 (low data)
			...many('aug', 15, 5) // 75 %, 20
		]);
		expect(sortSkills(skills, 'weakest').map((s) => s.target)).toEqual([
			'min',
			'aug',
			'maj',
			'dim'
		]);
		expect(sortSkills(skills, 'strongest').map((s) => s.target)).toEqual([
			'maj',
			'aug',
			'min',
			'dim'
		]);
		expect(sortSkills(skills, 'most-practiced').map((s) => s.target)).toEqual([
			'aug',
			'min',
			'maj',
			'dim'
		]);
	});

	it('keeps the same target id of different categories apart', () => {
		const skills = skillBreakdown([
			record({ category: 'scale', target: 'major' }),
			record({ category: 'chord', target: 'major' })
		]);
		expect(skills).toHaveLength(2);
	});
});

describe('confusion matrix (AG-031)', () => {
	const chord = (target: string, selected: string, options: string[]) =>
		record({ category: 'chord', target, selected, isCorrect: target === selected, options });
	const order = ['maj', 'min', 'dim', 'aug'];

	it('matches a hand-calculated matrix with exposure, row totals, and empty rows', () => {
		const matrix = confusionMatrix(
			[
				chord('maj', 'maj', ['maj', 'min']),
				chord('maj', 'min', ['maj', 'min']),
				chord('maj', 'maj', ['maj', 'min', 'dim']),
				chord('min', 'min', ['maj', 'min'])
			],
			'chord',
			order
		);
		expect(matrix.labels).toEqual(['maj', 'min', 'dim']);
		expect(matrix.optionSets).toBe(2);
		expect(matrix.total).toBe(4);
		const [maj, min, dim] = matrix.rows;
		expect(maj).toMatchObject({ target: 'maj', total: 3, correct: 2 });
		expect(maj.cells).toEqual([
			{ selected: 'maj', count: 2, exposures: 3, proportion: 2 / 3 },
			{ selected: 'min', count: 1, exposures: 3, proportion: 1 / 3 },
			// Offered once and never chosen: a genuine zero.
			{ selected: 'dim', count: 0, exposures: 1, proportion: 0 }
		]);
		expect(min.cells).toEqual([
			{ selected: 'maj', count: 0, exposures: 1, proportion: 0 },
			{ selected: 'min', count: 1, exposures: 1, proportion: 1 },
			// Never offered for a minor target: unobserved, not zero.
			{ selected: 'dim', count: 0, exposures: 0, proportion: null }
		]);
		// Diminished was offered but never asked: an empty row, never divided by zero.
		expect(dim).toMatchObject({ target: 'dim', total: 0, correct: 0 });
		expect(dim.cells.every((cell) => cell.proportion === null)).toBe(true);
		// Row-normalized proportions of an observed row sum to 1.
		expect(maj.cells.reduce((sum, c) => sum + (c.proportion ?? 0), 0)).toBeCloseTo(1, 10);
	});

	it('refuses to mix categories and handles no data', () => {
		expect(() =>
			confusionMatrix([chord('maj', 'maj', ['maj']), record({ category: 'scale' })], 'chord', order)
		).toThrow(RangeError);
		expect(confusionMatrix([], 'chord', order)).toEqual({
			category: 'chord',
			labels: [],
			rows: [],
			optionSets: 0,
			total: 0
		});
	});
});
