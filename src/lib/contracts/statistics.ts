/**
 * Statistics page DTOs and filters (roadmap §9.2, M07).
 */

import type {
	ConfusionMatrix,
	Granularity,
	SeriesBucket,
	SkillSort,
	SkillStats,
	Summary
} from '../core/analytics/statistics.js';
import type { Category, TrainingMode } from '../core/exercises/types.js';
import type { LocalDate } from '../core/time/zoned.js';

export const STATISTICS_RANGES = ['7d', '30d', '90d', '365d', 'all'] as const;
export type StatisticsRange = (typeof STATISTICS_RANGES)[number];
export const DEFAULT_STATISTICS_RANGE: StatisticsRange = '30d';
export const RANGE_LABELS: Record<StatisticsRange, string> = {
	'7d': 'Last 7 days',
	'30d': 'Last 30 days',
	'90d': 'Last 90 days',
	'365d': 'Last 365 days',
	all: 'All time'
};

/** `custom` = sessions not started from a preset. */
export const CUSTOM_CONFIGURATION = 'custom';

export interface StatisticsFilters {
	range: StatisticsRange;
	category?: Category;
	mode?: TrainingMode;
	/** A versioned preset id (`basic-intervals@1`) or `custom`. */
	configuration?: string;
	/** A configured playback setting, e.g. `ascending`. */
	playback?: string;
}

export interface FilterOption {
	id: string;
	label: string;
	/** Scored attempts with this value (within the other filters' date and category scope). */
	attempts: number;
}

export interface StatisticsResult {
	timezone: string;
	today: LocalDate;
	filters: StatisticsFilters;
	/** Inclusive local dates covered by the range. */
	from: LocalDate;
	to: LocalDate;
	/** Values present in the data, for the filter menus. */
	options: { modes: FilterOption[]; configurations: FilterOption[]; playbacks: FilterOption[] };
	summary: Summary;
	byCategory: Record<Category, Summary>;
	granularity: Granularity;
	series: SeriesBucket[];
	skills: SkillStats[];
	sort: SkillSort;
	/** Only with a category filter: answer IDs of different categories never share a matrix. */
	confusion: ConfusionMatrix | null;
}
