/**
 * Statistics service (AG-029 – AG-032) against a temporary database with known data.
 */

import { afterEach, describe, expect, it } from 'vitest';
import {
	createStatisticsService,
	parseSkillSort,
	parseStatisticsFilters
} from '#lib/server/services/statistics.js';
import { createScenario, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
afterEach(() => handle?.cleanup());

const timezone = 'Europe/Rome';

/** Known data around "today" = Saturday 28 November 2026 in Rome. */
function seed() {
	const scenario = createScenario();
	handle = scenario.handle;
	const { practise } = scenario;
	// Intervals, basic preset (ascending), 27 Nov: 3 answers.
	practise('basic-intervals', '2026-11-27T09:00:00Z', [
		{ at: '2026-11-27T09:01:00Z', answer: true, responseTimeMs: 1000 },
		{ at: '2026-11-27T09:02:00Z', answer: false, responseTimeMs: 3000, replayCount: 2 },
		{ at: '2026-11-27T09:03:00Z', answer: true, responseTimeMs: null }
	]);
	// Intervals, all simple intervals (mixed), 26 Nov: 2 correct.
	practise('all-simple-intervals', '2026-11-26T09:00:00Z', [
		['2026-11-26T09:01:00Z', true],
		['2026-11-26T09:02:00Z', true]
	]);
	// Intervals, custom configuration, 25 Nov: 1 wrong.
	practise('basic-intervals', '2026-11-25T09:00:00Z', [['2026-11-25T09:01:00Z', false]], {
		config: { presetId: undefined }
	});
	// 23:30 on 21 Nov in Rome: outside the last 7 days (22–28 Nov).
	practise('basic-intervals', '2026-11-21T22:00:00Z', [['2026-11-21T22:30:00Z', false]]);
	// 00:30 on 22 Nov in Rome: inside.
	practise('basic-intervals', '2026-11-21T23:00:00Z', [['2026-11-21T23:30:00Z', true]]);
	// Chords, two answer pools, 28 Nov. Major is always answered as minor; minor correctly.
	const confuse = (target: string, options: string[]) =>
		target === 'maj' ? 'min' : options.includes(target) ? target : options[0];
	practise(
		'major-vs-minor-chords',
		'2026-11-28T08:00:00Z',
		Array.from({ length: 6 }, (_, i) => ({ at: `2026-11-28T08:0${i + 1}:00Z`, answer: confuse }))
	);
	practise(
		'triads',
		'2026-11-28T09:00:00Z',
		Array.from({ length: 6 }, (_, i) => ({ at: `2026-11-28T09:0${i + 1}:00Z`, answer: confuse }))
	);
	const statistics = createStatisticsService({
		db: handle.db,
		now: () => Date.parse('2026-11-28T12:00:00Z')
	});
	return { statistics, userId: scenario.userId };
}

/** Independent SQL computation of chord (target, selected) counts, for cross-checking. */
function chordPairs() {
	return handle.sqlite
		.prepare(
			`select q.target_id as target, a.selected_answer_id as selected, count(*) as n
			 from attempts a join questions q on q.id = a.question_id
			 join sessions s on s.id = q.session_id
			 where s.exercise_id like 'chord%' group by 1, 2`
		)
		.all() as { target: string; selected: string; n: number }[];
}

describe('statistics service (AG-029)', () => {
	it('uses local date bounds of the profile timezone', () => {
		const { statistics, userId } = seed();
		const week = statistics.getStatistics(userId, { timezone, filters: { range: '7d' } });
		expect(week.from).toBe('2026-11-22');
		expect(week.to).toBe('2026-11-28');
		// 3 + 2 + 1 + 1 intervals (the 21 Nov answer is excluded) and 12 chords.
		expect(week.summary.attempts).toBe(19);
		expect(week.byCategory.interval.attempts).toBe(7);
		expect(week.byCategory.chord.attempts).toBe(12);
		expect(week.byCategory.scale).toMatchObject({ attempts: 0, accuracy: null });
		expect(week.granularity).toBe('day');
		expect(week.series).toHaveLength(7);
		expect(week.series.map((b) => b.attempts)).toEqual([1, 0, 0, 1, 2, 3, 12]);

		const all = statistics.getStatistics(userId, { timezone, filters: { range: 'all' } });
		expect(all.from).toBe('2026-11-21');
		expect(all.summary.attempts).toBe(20);
	});

	it('filters by category, configuration, playback, and mode with exact metrics', () => {
		const { statistics, userId } = seed();
		const basic = statistics.getStatistics(userId, {
			timezone,
			filters: { range: '7d', category: 'interval', configuration: 'basic-intervals@1' }
		});
		// 27 Nov (3 answers) and 22 Nov (1 correct): 4 answers.
		expect(basic.summary).toEqual({
			attempts: 4,
			correct: 3,
			accuracy: 0.75,
			medianResponseMs: 1000, // non-null times: 1000, 3000, 1000
			responseSamples: 3,
			meanReplays: { numerator: 2, denominator: 4, value: 0.5 },
			noReplayAccuracy: { numerator: 3, denominator: 3, value: 1 }
		});
		expect(basic.options.configurations).toEqual([
			{ id: 'all-simple-intervals@1', label: 'All simple intervals (v1)', attempts: 2 },
			{ id: 'basic-intervals@1', label: 'Basic intervals (v1)', attempts: 4 },
			{ id: 'custom', label: 'Custom configuration', attempts: 1 }
		]);

		const custom = statistics.getStatistics(userId, {
			timezone,
			filters: { range: '7d', configuration: 'custom' }
		});
		expect(custom.summary).toMatchObject({ attempts: 1, correct: 0, accuracy: 0 });

		const mixed = statistics.getStatistics(userId, {
			timezone,
			filters: { range: '7d', playback: 'mixed' }
		});
		expect(mixed.summary).toMatchObject({ attempts: 2, correct: 2 });

		// No data: explicit zeros and nulls, never 0 % accuracy.
		const assessment = statistics.getStatistics(userId, {
			timezone,
			filters: { range: '7d', mode: 'assessment' }
		});
		expect(assessment.summary).toMatchObject({
			attempts: 0,
			accuracy: null,
			medianResponseMs: null
		});
		expect(assessment.series.every((b) => b.accuracy === null)).toBe(true);
		expect(assessment.skills).toEqual([]);
		expect(assessment.options.modes).toEqual([{ id: 'practice', label: 'Practice', attempts: 19 }]);
	});

	it('parses filters from the URL and ignores invalid values', () => {
		expect(
			parseStatisticsFilters(
				new URLSearchParams(
					'range=90d&category=chord&mode=practice&configuration=triads@1&playback=harmonic'
				)
			)
		).toEqual({
			range: '90d',
			category: 'chord',
			mode: 'practice',
			configuration: 'triads@1',
			playback: 'harmonic'
		});
		expect(
			parseStatisticsFilters(
				new URLSearchParams(
					'range=2y&category=drums&mode=x&configuration=%3Cscript%3E&playback=A B'
				)
			)
		).toEqual({ range: '30d' });
		expect(parseSkillSort('strongest')).toBe('strongest');
		expect(parseSkillSort('random')).toBe('weakest');
	});
});

describe('confusion matrix and skills (AG-031, AG-032)', () => {
	it('matches an independent SQL count, with exposure from two answer pools', () => {
		const { statistics, userId } = seed();
		const result = statistics.getStatistics(userId, {
			timezone,
			filters: { range: '7d', category: 'chord' }
		});
		const matrix = result.confusion!;
		expect(matrix.category).toBe('chord');
		expect(matrix.optionSets).toBe(2);
		expect(matrix.total).toBe(12);
		for (const pair of chordPairs()) {
			const row = matrix.rows.find((r) => r.target === pair.target)!;
			expect(row.cells.find((c) => c.selected === pair.selected)!.count).toBe(pair.n);
		}
		expect(matrix.rows.reduce((sum, row) => sum + row.total, 0)).toBe(12);
		// Major was always answered as minor.
		const major = matrix.rows.find((r) => r.target === 'maj')!;
		expect(major.total).toBeGreaterThan(0);
		expect(major.correct).toBe(0);
		expect(major.cells.find((c) => c.selected === 'min')!.proportion).toBe(1);
		// Diminished was offered only by the triads pool, so its exposure for a minor target is
		// the number of minor questions in the triads session, fewer than all minor questions.
		const minor = matrix.rows.find((r) => r.target === 'min')!;
		const triadsMinor = handle.sqlite
			.prepare(
				`select count(*) as n from questions q join sessions s on s.id = q.session_id
				 where q.target_id = 'min' and s.config_json like '%triads@1%'`
			)
			.get() as { n: number };
		const pairMinor = minor.total - triadsMinor.n;
		expect(pairMinor).toBeGreaterThan(0);
		expect(minor.cells.find((c) => c.selected === 'dim')!.exposures).toBe(triadsMinor.n);

		// Without a category there is no matrix: IDs of different categories are never mixed.
		expect(
			statistics.getStatistics(userId, { timezone, filters: { range: '7d' } }).confusion
		).toBeNull();
	});

	it('lists per-target skills with sample counts and puts low-data skills last', () => {
		const { statistics, userId } = seed();
		const result = statistics.getStatistics(userId, {
			timezone,
			filters: { range: '7d', category: 'chord' },
			sort: 'weakest'
		});
		const total = result.skills.reduce((sum, skill) => sum + skill.attempts, 0);
		expect(total).toBe(12);
		for (const skill of result.skills) {
			expect(skill.lowData).toBe(skill.attempts < 10);
			expect(skill.accuracy).toBe(skill.correct / skill.attempts);
		}
		// With 12 chord answers over up to 4 targets, every skill has fewer than 10 attempts.
		expect(result.skills.length).toBeGreaterThan(1);
		expect(result.skills.every((s) => s.lowData)).toBe(true);
	});
});
