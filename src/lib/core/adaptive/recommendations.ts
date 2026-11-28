/**
 * Daily practice recommendation (roadmap §10.2, AG-039; ADR 0013).
 *
 * In order of preference:
 * 1. **Confusion:** a target that is often answered as one specific other answer, with enough
 *    evidence → error-focused practice on just those two answers.
 * 2. **Low accuracy:** the weakest target with enough evidence → an adaptive session in that
 *    context, which favours it.
 * 3. **Exploration:** too little evidence to diagnose anything → balanced practice, said plainly.
 *
 * Every recommendation carries its evidence (counts and sample sizes), never a bare percentage.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import type { ExerciseConfig, StructureId } from '../exercises/types.js';
import type { ContextEvidence, SkillContext, SkillEstimate } from './skills.js';

export const RECOMMENDER = {
	version: 'recommend-1',
	/** Answers a target needs before it can be called weak or confused. */
	minAttempts: 10,
	/** A confusion needs this many wrong answers of the same kind… */
	confusionMinCount: 5,
	/** …and this share of the target's answers. */
	confusionMinRate: 0.2,
	/** Targets below this smoothed accuracy count as weak. */
	weakMean: 0.8,
	/** Length of recommended sessions. */
	questionCount: 20
} as const;

export interface PracticeContext {
	context: SkillContext;
	/** The most recent configuration used in this context (template for a new session). */
	config: ExerciseConfig;
	evidence: ContextEvidence;
}

interface Evidence {
	target: StructureId;
	attempts: number;
	correct: number;
	mean: number;
}

export type Recommendation =
	| {
			kind: 'confusion';
			version: string;
			target: Evidence;
			confusedWith: StructureId;
			/** Wrong answers of this kind, and their share of the target's answers. */
			count: number;
			rate: number;
			config: ExerciseConfig;
	  }
	| { kind: 'weakness'; version: string; target: Evidence; config: ExerciseConfig }
	| {
			kind: 'explore';
			version: string;
			/**
			 * `no-data`: nothing practised yet; `insufficient`: too few answers per structure to
			 * diagnose; `no-weakness`: enough evidence, and nothing is weak or confused.
			 */
			reason: 'no-data' | 'insufficient' | 'no-weakness';
			attempts: number;
			config: ExerciseConfig | null;
	  };

const toEvidence = (e: SkillEstimate): Evidence => ({
	target: e.target,
	attempts: e.attempts,
	correct: e.correct,
	mean: e.mean
});

function adaptiveConfig(base: ExerciseConfig, pool?: StructureId[]): ExerciseConfig {
	const config = {
		...base,
		mode: 'adaptive',
		questionCount: RECOMMENDER.questionCount,
		answerPool: pool ?? [...base.answerPool]
	} as ExerciseConfig & { adaptive?: unknown };
	delete config.presetId;
	delete config.adaptive;
	return config;
}

export function recommend(
	contexts: readonly PracticeContext[],
	/** Catalog order of a category's structures, to order an error-focused pool. */
	order: (category: string) => readonly StructureId[]
): Recommendation {
	const settings = RECOMMENDER;
	let best: Extract<Recommendation, { kind: 'confusion' }> | null = null;
	for (const { context, config, evidence } of contexts) {
		for (const pair of evidence.confusions) {
			const estimate = evidence.estimates.find((e) => e.target === pair.target);
			if (!estimate || estimate.attempts < settings.minAttempts) continue;
			const rate = pair.count / estimate.attempts;
			if (pair.count < settings.confusionMinCount || rate < settings.confusionMinRate) continue;
			if (best && (rate < best.rate || (rate === best.rate && pair.count <= best.count))) continue;
			const catalog = order(context.category);
			const pool = [pair.target, pair.selected].sort(
				(a, b) => catalog.indexOf(a) - catalog.indexOf(b)
			);
			best = {
				kind: 'confusion',
				version: settings.version,
				target: toEvidence(estimate),
				confusedWith: pair.selected,
				count: pair.count,
				rate,
				config: adaptiveConfig(config, pool)
			};
		}
	}
	if (best) return best;

	let weakest: { estimate: SkillEstimate; config: ExerciseConfig } | null = null;
	for (const { config, evidence } of contexts) {
		for (const estimate of evidence.estimates) {
			if (estimate.attempts < settings.minAttempts || estimate.mean >= settings.weakMean) continue;
			if (
				weakest &&
				(estimate.mean > weakest.estimate.mean ||
					(estimate.mean === weakest.estimate.mean &&
						estimate.attempts <= weakest.estimate.attempts))
			) {
				continue;
			}
			weakest = { estimate, config };
		}
	}
	if (weakest) {
		return {
			kind: 'weakness',
			version: settings.version,
			target: toEvidence(weakest.estimate),
			config: adaptiveConfig(weakest.config)
		};
	}

	const attempts = contexts.reduce((sum, c) => sum + c.evidence.attempts, 0);
	const busiest = [...contexts].sort((a, b) => b.evidence.attempts - a.evidence.attempts)[0];
	return {
		kind: 'explore',
		version: settings.version,
		reason:
			attempts === 0
				? 'no-data'
				: contexts.some((c) => c.evidence.estimates.some((e) => e.attempts >= settings.minAttempts))
					? 'no-weakness'
					: 'insufficient',
		attempts,
		config: busiest ? adaptiveConfig(busiest.config) : null
	};
}

export interface RecommendationText {
	title: string;
	/** Why, in one sentence, with the evidence and its sample size. */
	reason: string;
	/** Label of the start button. */
	action: string;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Human explanation of a recommendation; `label` turns structure IDs into names. */
export function describeRecommendation(
	recommendation: Recommendation,
	label: (category: string, id: StructureId) => string
): RecommendationText {
	switch (recommendation.kind) {
		case 'confusion': {
			const category = recommendation.config.category;
			const target = label(category, recommendation.target.target);
			const other = label(category, recommendation.confusedWith);
			return {
				title: `${target} vs ${other}`,
				reason:
					`You answered ${other} for ${recommendation.count} of your ` +
					`${recommendation.target.attempts} recent ${target} questions ` +
					`(${percent(recommendation.rate)}). A short session with just these two answers ` +
					'trains the difference.',
				action: 'Practise the difference'
			};
		}
		case 'weakness': {
			const category = recommendation.config.category;
			const target = label(category, recommendation.target.target);
			return {
				title: `Focus on ${target}`,
				reason:
					`${target} is your weakest answer with enough data: ` +
					`${recommendation.target.correct} of ${recommendation.target.attempts} correct ` +
					`(estimated ${percent(recommendation.target.mean)}). An adaptive session asks it more ` +
					'often, alongside the other answers.',
				action: 'Start adaptive practice'
			};
		}
		case 'explore':
			return {
				title: recommendation.reason === 'no-weakness' ? 'Keep it varied' : 'Balanced practice',
				reason:
					recommendation.reason === 'no-data'
						? 'There are no answers yet, so there is nothing to diagnose. Start with balanced practice.'
						: recommendation.reason === 'insufficient'
							? `${recommendation.attempts} recent answers are not enough to tell what is hard for ` +
								'you (each answer needs at least 10). Balanced practice gathers that evidence.'
							: 'No answer with enough data is weak or often confused. An adaptive session keeps ' +
								'checking the less practised ones.',
				action: 'Start adaptive practice'
			};
	}
}

/** Why an adaptive question was chosen, shown after the answer. */
export function describeSelection(
	selection: { reason: string; mean: number; attempts: number },
	targetLabel: string
): string {
	switch (selection.reason) {
		case 'balanced':
			return 'Balanced selection: there are not enough answers in this setup yet to adapt.';
		case 'exploration':
			return 'Random pick: one question in four keeps every answer in practice.';
		case 'weakness':
			return (
				`Chosen because ${targetLabel} is one of your weaker answers here ` +
				`(estimated ${percent(selection.mean)} from ${selection.attempts} answers).`
			);
		default:
			return (
				`Chosen because ${targetLabel} has few answers here so far (${selection.attempts}), ` +
				'so its estimate is still uncertain.'
			);
	}
}
