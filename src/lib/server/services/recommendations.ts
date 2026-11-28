/**
 * Daily recommendation and skill estimates (roadmap §9.2 item 8, §10, AG-037, AG-039; ADR 0013).
 */

import type { RecommendationDto } from '#lib/contracts/recommendations.js';
import { describeRecommendation, recommend } from '#lib/core/adaptive/recommendations.js';
import {
	estimateContext,
	SKILL_MODEL,
	type ContextEvidence,
	type SkillContext
} from '#lib/core/adaptive/skills.js';
import { configFromPreset, getPreset } from '#lib/core/exercises/presets.js';
import { structureLabel, structureOrder } from '#lib/core/exercises/describe.js';
import type { ExerciseConfig } from '#lib/core/exercises/types.js';
import type { AppDatabase } from '../db/connection.js';
import { contextGroups } from './skill-evidence.js';

export interface ContextEstimates extends ContextEvidence {
	context: SkillContext;
	config: ExerciseConfig;
}

/** Starting point when nothing has been practised yet. */
function defaultConfig(): ExerciseConfig {
	const config = { ...configFromPreset(getPreset('basic-intervals')!, 20), mode: 'adaptive' };
	delete (config as { presetId?: string }).presetId;
	return config as ExerciseConfig;
}

export function createRecommendationService({
	db,
	now = Date.now
}: {
	db: AppDatabase;
	now?: () => number;
}) {
	function estimates(userId: string, filter: { category?: string } = {}): ContextEstimates[] {
		return db.transaction((tx) =>
			[...contextGroups(tx, userId, now(), filter).values()]
				.map((group) => ({
					context: group.context,
					config: group.config,
					...estimateContext(group.context.pool, group.observations)
				}))
				.sort((a, b) => b.attempts - a.attempts)
		);
	}

	function daily(userId: string): RecommendationDto {
		const contexts = estimates(userId);
		const recommendation = recommend(
			contexts.map(({ context, config, ...evidence }) => ({ context, config, evidence })),
			structureOrder
		);
		return {
			recommendation,
			text: describeRecommendation(recommendation, structureLabel),
			config: recommendation.config ?? defaultConfig(),
			windowDays: SKILL_MODEL.windowDays
		};
	}

	return { daily, estimates };
}

export type RecommendationService = ReturnType<typeof createRecommendationService>;
