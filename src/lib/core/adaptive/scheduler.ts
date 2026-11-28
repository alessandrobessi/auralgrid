/**
 * Adaptive target scheduler (roadmap §10.2, AG-038; ADR 0013).
 *
 * - Only targets of the session's answer pool are eligible.
 * - With little evidence in the context, targets come from balanced shuffled blocks (the
 *   practice scheduler), so nothing is diagnosed from a handful of answers.
 * - Otherwise a share of picks (`explorationRate`) is uniform; the rest is weighted by
 *   `max(minWeight, 1 − mean) + 1 / sqrt(n + 1)`: weakness plus uncertainty.
 * - A target is never picked a third time in a row when another target is eligible.
 * - Randomness is injected (`Rng`), so every decision is reproducible in tests.
 *
 * Assessments never use this scheduler: they follow their fixed blueprint.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { selectBalancedTarget } from '../exercises/scheduler.js';
import type { StructureId } from '../exercises/types.js';
import type { Rng } from '../random.js';
import type { SkillEstimate } from './skills.js';

export interface SchedulerSettings {
	version: string;
	explorationRate: number;
	minWeight: number;
	maxRepeat: number;
	minEvidencePerTarget: number;
}

/** Versioned product defaults; stored with every adaptive session. */
export const ADAPTIVE_SCHEDULER: Readonly<SchedulerSettings> = {
	version: 'adaptive-1',
	explorationRate: 0.25,
	minWeight: 0.05,
	maxRepeat: 2,
	/** Below this many answers per pool target (on average), use balanced blocks. */
	minEvidencePerTarget: 3
};

export type SelectionReason =
	/** Balanced blocks: not enough evidence yet. */
	| 'balanced'
	/** One of the uniform exploration picks. */
	| 'exploration'
	/** Weighted pick where low accuracy dominated the weight. */
	| 'weakness'
	/** Weighted pick where too few answers (uncertainty) dominated the weight. */
	| 'uncertainty';

export interface Selection {
	target: StructureId;
	reason: SelectionReason;
	/** Evidence for the chosen target at the time of the pick. */
	mean: number;
	attempts: number;
	/** Probability with which this target was drawn; null for balanced blocks. */
	probability: number | null;
}

export interface TargetWeight {
	target: StructureId;
	weakness: number;
	uncertainty: number;
	weight: number;
}

type Evidence = Pick<SkillEstimate, 'target' | 'mean' | 'attempts'>;

export function adaptiveWeights(
	estimates: readonly Evidence[],
	minWeight: number = ADAPTIVE_SCHEDULER.minWeight
): TargetWeight[] {
	return estimates.map((estimate) => {
		const weakness = Math.max(minWeight, 1 - estimate.mean);
		const uncertainty = 1 / Math.sqrt(estimate.attempts + 1);
		return { target: estimate.target, weakness, uncertainty, weight: weakness + uncertainty };
	});
}

/** Targets that would not exceed the repetition limit. */
export function eligibleTargets(
	pool: readonly StructureId[],
	issued: readonly StructureId[],
	maxRepeat: number = ADAPTIVE_SCHEDULER.maxRepeat
): StructureId[] {
	const recent = issued.slice(-maxRepeat);
	const blocked =
		recent.length === maxRepeat && recent.every((target) => target === recent[0])
			? recent[0]
			: null;
	const eligible = pool.filter((target) => target !== blocked);
	return eligible.length > 0 ? eligible : [...pool];
}

function weightedPick<T>(rng: Rng, items: readonly T[], weights: readonly number[]): number {
	const total = weights.reduce((a, b) => a + b, 0);
	let threshold = rng() * total;
	for (let i = 0; i < items.length; i++) {
		threshold -= weights[i];
		if (threshold < 0) return i;
	}
	return items.length - 1;
}

export function selectAdaptiveTarget(input: {
	pool: readonly StructureId[];
	estimates: readonly Evidence[];
	/** Targets already issued in this session, in order. */
	issued: readonly StructureId[];
	rng: Rng;
	settings?: Partial<SchedulerSettings>;
}): Selection {
	const settings = { ...ADAPTIVE_SCHEDULER, ...input.settings };
	const { pool, rng } = input;
	if (pool.length === 0) throw new RangeError('Answer pool is empty');
	const byTarget = new Map(input.estimates.map((e) => [e.target, e]));
	const evidence = (target: StructureId): Evidence =>
		byTarget.get(target) ?? { target, attempts: 0, mean: 0.5 };
	const totalAttempts = pool.reduce((sum, target) => sum + evidence(target).attempts, 0);

	if (totalAttempts < settings.minEvidencePerTarget * pool.length) {
		const target = selectBalancedTarget(pool, input.issued, rng);
		const e = evidence(target);
		return { target, reason: 'balanced', mean: e.mean, attempts: e.attempts, probability: null };
	}

	const eligible = eligibleTargets(pool, input.issued, settings.maxRepeat);
	const weights = adaptiveWeights(eligible.map(evidence), settings.minWeight);
	const total = weights.reduce((sum, w) => sum + w.weight, 0);
	const probabilityOf = (index: number) =>
		settings.explorationRate / eligible.length +
		(1 - settings.explorationRate) * (weights[index].weight / total);

	if (rng() < settings.explorationRate) {
		const index = Math.floor(rng() * eligible.length);
		const e = evidence(eligible[index]);
		return {
			target: eligible[index],
			reason: 'exploration',
			mean: e.mean,
			attempts: e.attempts,
			probability: probabilityOf(index)
		};
	}
	const index = weightedPick(
		rng,
		eligible,
		weights.map((w) => w.weight)
	);
	const chosen = weights[index];
	const e = evidence(chosen.target);
	return {
		target: chosen.target,
		reason: chosen.weakness >= chosen.uncertainty ? 'weakness' : 'uncertainty',
		mean: e.mean,
		attempts: e.attempts,
		probability: probabilityOf(index)
	};
}
