/**
 * Mastery states (roadmap §10.3, AG-041; ADR 0014).
 *
 * Initial product rules, not validated psychometric standards. A state always belongs to one
 * comparable skill context (see `skills.ts`) and the versions of these rules and of the skill
 * model. States are evaluated from the most to the least advanced:
 *
 * | State      | Rule (compatible attempts in the skill model's trailing period)              |
 * | ---------- | ---------------------------------------------------------------------------- |
 * | Mastered   | ≥ 40 attempts, estimate ≥ 90 %, and ≥ 80 % correct on the latest 20 attempts  |
 * | Proficient | ≥ 20 attempts and estimate ≥ 75 % (includes "Mastered except one condition")  |
 * | Developing | ≥ 20 attempts and estimate < 75 %                                             |
 * | Exploring  | 1–19 attempts: not enough evidence for a judgement                            |
 * | Unassessed | no attempts                                                                   |
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { posterior, SKILL_MODEL, type SkillEstimate } from './skills.js';

export const MASTERY_RULES = {
	version: 'mastery-1',
	minAttemptsForJudgement: 20,
	proficientMean: 0.75,
	masteredAttempts: 40,
	masteredMean: 0.9,
	recentAttempts: 20,
	recentAccuracy: 0.8
} as const;

export const MASTERY_STATES = [
	'unassessed',
	'exploring',
	'developing',
	'proficient',
	'mastered'
] as const;
export type MasteryState = (typeof MASTERY_STATES)[number];

export const MASTERY_LABELS: Record<MasteryState, string> = {
	unassessed: 'Unassessed',
	exploring: 'Exploring',
	developing: 'Developing',
	proficient: 'Proficient',
	mastered: 'Mastered'
};

/** Order of achievement (higher is further). */
export const masteryRank = (state: MasteryState) => MASTERY_STATES.indexOf(state);

export interface MasteryResult {
	state: MasteryState;
	estimate: SkillEstimate;
	/** Correct answers and count among the latest `recentAttempts` compatible attempts. */
	recent: { correct: number; attempts: number };
	/** Plain-language reason for the state, with the numbers behind it. */
	because: string;
	/** What is still missing for the next state; null at Mastered. */
	next: string | null;
	rulesVersion: string;
	modelVersion: string;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

/**
 * Mastery of one target from its compatible attempts, oldest first (`true` = correct).
 */
export function masteryOf(target: string, outcomes: readonly boolean[]): MasteryResult {
	const rules = MASTERY_RULES;
	const correct = outcomes.filter(Boolean).length;
	const estimate = posterior(target, correct, outcomes.length);
	const latest = outcomes.slice(-rules.recentAttempts);
	const recent = { correct: latest.filter(Boolean).length, attempts: latest.length };
	const recentRate = recent.attempts === 0 ? 0 : recent.correct / recent.attempts;
	const n = outcomes.length;
	const base = { estimate, recent, rulesVersion: rules.version, modelVersion: SKILL_MODEL.version };
	const evidence = `${correct} of ${n} correct, estimated ${percent(estimate.mean)}`;

	if (
		n >= rules.masteredAttempts &&
		estimate.mean >= rules.masteredMean &&
		recentRate >= rules.recentAccuracy
	) {
		return {
			...base,
			state: 'mastered',
			because: `${evidence}; ${recent.correct} of the latest ${recent.attempts} correct.`,
			next: null
		};
	}
	if (n >= rules.minAttemptsForJudgement && estimate.mean >= rules.proficientMean) {
		const missing: string[] = [];
		if (n < rules.masteredAttempts) missing.push(`${rules.masteredAttempts - n} more answers`);
		if (estimate.mean < rules.masteredMean) {
			missing.push(`an estimate of ${percent(rules.masteredMean)}`);
		}
		if (recentRate < rules.recentAccuracy) {
			missing.push(
				`${percent(rules.recentAccuracy)} on the latest ${rules.recentAttempts} (now ${recent.correct})`
			);
		}
		return {
			...base,
			state: 'proficient',
			because: `${evidence}.`,
			next: `Mastered needs ${missing.join(', ')}.`
		};
	}
	if (n >= rules.minAttemptsForJudgement) {
		return {
			...base,
			state: 'developing',
			because: `${evidence}.`,
			next: `Proficient needs an estimate of ${percent(rules.proficientMean)}.`
		};
	}
	if (n > 0) {
		return {
			...base,
			state: 'exploring',
			because: `Only ${n} answer${n === 1 ? '' : 's'} so far: not enough to judge.`,
			next: `${rules.minAttemptsForJudgement - n} more answers before a first judgement.`
		};
	}
	return {
		...base,
		state: 'unassessed',
		because: 'No answers yet.',
		next: `${rules.minAttemptsForJudgement} answers before a first judgement.`
	};
}
