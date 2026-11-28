/**
 * Skill contexts and estimates (roadmap §10.1, AG-037; ADR 0013).
 *
 * A *skill context* groups attempts that measure the same thing: same category, playback setting,
 * instrument, and exact answer pool (a 2-option practice is not comparable with a 12-option one).
 * Practice and adaptive sessions share contexts; assessments are kept separate.
 *
 * Each target in a context gets a Beta(1, 1) posterior from its successes C and failures F:
 * mean = (1 + C) / (2 + C + F). This is a smoothed success rate, not an ability rating: it assumes
 * comparable items and ignores guessing and forgetting.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import type { Category, ExerciseConfig, StructureId } from '../exercises/types.js';

/** Versioned model settings; recorded in every adaptive session. */
export const SKILL_MODEL = {
	version: 'beta-1-1@1',
	priorSuccesses: 1,
	priorFailures: 1,
	/** Only attempts from this many trailing days count. */
	windowDays: 90
} as const;

export interface SkillContext {
	category: Category;
	/** Configured playback setting (e.g. `ascending`, `mixed`). */
	playback: string;
	instrument: string;
	/** Sorted answer pool. */
	pool: StructureId[];
}

export function contextOf(
	config: Pick<ExerciseConfig, 'category' | 'playback' | 'instrument' | 'answerPool'>
): SkillContext {
	return {
		category: config.category,
		playback: config.playback,
		instrument: config.instrument,
		pool: [...config.answerPool].sort()
	};
}

/** Stable fingerprint of a context: `interval|ascending|synth|M3+P4+P5`. */
export function contextKey(context: SkillContext): string {
	return [
		context.category,
		context.playback,
		context.instrument,
		[...context.pool].sort().join('+')
	].join('|');
}

/** Versioned skill key: `v1:<context>:<target>`. */
export function skillKey(context: SkillContext, target: StructureId): string {
	return `v1:${contextKey(context)}:${target}`;
}

export function sameContext(a: SkillContext, b: SkillContext): boolean {
	return contextKey(a) === contextKey(b);
}

export interface SkillEstimate {
	target: StructureId;
	/** Scored attempts in the trailing period. */
	attempts: number;
	correct: number;
	/** Posterior Beta(alpha, beta). */
	alpha: number;
	beta: number;
	/** Posterior mean (smoothed accuracy). */
	mean: number;
	/** Posterior standard deviation: the uncertainty of the estimate. */
	sd: number;
}

export function posterior(target: StructureId, correct: number, attempts: number): SkillEstimate {
	if (correct < 0 || attempts < correct) throw new RangeError('Invalid counts');
	const alpha = SKILL_MODEL.priorSuccesses + correct;
	const beta = SKILL_MODEL.priorFailures + attempts - correct;
	const total = alpha + beta;
	return {
		target,
		attempts,
		correct,
		alpha,
		beta,
		mean: alpha / total,
		sd: Math.sqrt((alpha * beta) / (total * total * (total + 1)))
	};
}

export interface Observation {
	target: StructureId;
	selected: StructureId;
	isCorrect: boolean;
}

export interface ContextEvidence {
	/** One estimate per pool target (targets without attempts get the prior). */
	estimates: SkillEstimate[];
	/** Wrong answers per (target, selected) pair. */
	confusions: { target: StructureId; selected: StructureId; count: number }[];
	attempts: number;
}

/** Estimates for every target of a pool from the context's observations. */
export function estimateContext(
	pool: readonly StructureId[],
	observations: readonly Observation[]
): ContextEvidence {
	const counts = new Map(pool.map((target) => [target, { attempts: 0, correct: 0 }]));
	const confusions = new Map<string, { target: string; selected: string; count: number }>();
	let attempts = 0;
	for (const observation of observations) {
		const count = counts.get(observation.target);
		if (!count) continue; // not part of this pool
		attempts++;
		count.attempts++;
		if (observation.isCorrect) count.correct++;
		else {
			const key = `${observation.target}>${observation.selected}`;
			const pair = confusions.get(key) ?? {
				target: observation.target,
				selected: observation.selected,
				count: 0
			};
			pair.count++;
			confusions.set(key, pair);
		}
	}
	return {
		estimates: pool.map((target) => {
			const { attempts: n, correct } = counts.get(target)!;
			return posterior(target, correct, n);
		}),
		confusions: [...confusions.values()].sort(
			(a, b) => b.count - a.count || a.target.localeCompare(b.target)
		),
		attempts
	};
}
