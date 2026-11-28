/**
 * Assessment overview DTOs (roadmap §9.3, AG-035).
 */

import type { WeeklyResult } from '../core/assessments/protocols.js';
import type { Category } from '../core/exercises/types.js';
import type { LocalDate } from '../core/time/zoned.js';

export interface ProtocolOverview {
	id: string;
	version: number;
	name: string;
	description: string;
	category: Category;
	/** Questions per run. */
	items: number;
	/** Answer options per question (constant pool). */
	options: number;
	/** 1 / options: the expected accuracy of guessing. */
	chance: number;
	/** A run in progress, which can be resumed. */
	activeSessionId: string | null;
	/** The weekly result of the current week, if a run was completed this week. */
	thisWeek: WeeklyResult | null;
	/** Weekly results, oldest first (first completed run of each week). */
	weekly: WeeklyResult[];
	completedRuns: number;
	/** Runs ended early; never part of the trend. */
	incompleteRuns: number;
}

export interface AssessmentOverview {
	timezone: string;
	/** Monday of the current local week. */
	weekStart: LocalDate;
	protocols: ProtocolOverview[];
}
