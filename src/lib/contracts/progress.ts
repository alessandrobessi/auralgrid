/**
 * Progress page DTOs (roadmap §10.3, AG-042, AG-043).
 */

import type { GradeProgress } from '../core/adaptive/grades.js';
import type { MasteryResult } from '../core/adaptive/mastery.js';
import type { SkillContext } from '../core/adaptive/skills.js';
import type { ExerciseConfig } from '../core/exercises/types.js';

export interface ContextMastery {
	key: string;
	context: SkillContext;
	/** Preset name when the context matches a preset; otherwise a description. */
	label: string;
	/** Adaptive session configuration for the Practise button. */
	practiceConfig: ExerciseConfig;
	attempts: number;
	skills: MasteryResult[];
}

export interface ProgressOverview {
	rulesVersion: string;
	modelVersion: string;
	gradesVersion: string;
	windowDays: number;
	contexts: ContextMastery[];
	grades: GradeProgress[];
	unavailableGrades: readonly string[];
}
