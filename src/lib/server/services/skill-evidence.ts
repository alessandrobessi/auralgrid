/**
 * Compatible evidence for skill estimates (roadmap §10.1, AG-037; ADR 0013).
 *
 * Reads the scored practice and adaptive attempts of a user in the skill model's trailing window
 * and groups them by skill context (category, playback setting, instrument, exact pool).
 * Assessments and running sessions of other modes never mix in.
 */

import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import {
	contextKey,
	contextOf,
	estimateContext,
	SKILL_MODEL,
	type ContextEvidence,
	type Observation,
	type SkillContext
} from '#lib/core/adaptive/skills.js';
import type { ExerciseConfig } from '#lib/core/exercises/types.js';
import type { AppDatabase } from '../db/connection.js';
import { attempts, exerciseDefinitions, questions, sessions } from '../db/schema.js';

type Tx = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];
type Db = AppDatabase | Tx;

export interface ContextGroup {
	context: SkillContext;
	/** Most recent configuration used in the context. */
	config: ExerciseConfig;
	observations: Observation[];
	lastAnsweredAt: number;
}

/** All contexts with attempts in the window, keyed by context fingerprint. */
export function contextGroups(
	db: Db,
	userId: string,
	now: number,
	filter: { category?: string } = {}
): Map<string, ContextGroup> {
	const since = now - SKILL_MODEL.windowDays * 86_400_000;
	const conditions = [
		eq(sessions.userId, userId),
		inArray(sessions.mode, ['practice', 'adaptive']),
		gte(attempts.answeredAt, since)
	];
	if (filter.category) conditions.push(eq(exerciseDefinitions.category, filter.category));
	const rows = db
		.select({
			sessionId: sessions.id,
			configJson: sessions.configJson,
			target: questions.targetId,
			selected: attempts.selectedAnswerId,
			isCorrect: attempts.isCorrect,
			answeredAt: attempts.answeredAt
		})
		.from(attempts)
		.innerJoin(questions, eq(questions.id, attempts.questionId))
		.innerJoin(sessions, eq(sessions.id, questions.sessionId))
		.innerJoin(exerciseDefinitions, eq(exerciseDefinitions.id, sessions.exerciseId))
		.where(and(...conditions))
		// Oldest first: mastery's "latest 20 attempts" rule depends on the order.
		.orderBy(asc(attempts.answeredAt), asc(attempts.id))
		.all();

	const configs = new Map<string, ExerciseConfig>();
	const groups = new Map<string, ContextGroup>();
	for (const row of rows) {
		let config = configs.get(row.sessionId);
		if (!config)
			configs.set(row.sessionId, (config = JSON.parse(row.configJson) as ExerciseConfig));
		const context = contextOf(config);
		const key = contextKey(context);
		let group = groups.get(key);
		if (!group) {
			group = { context, config, observations: [], lastAnsweredAt: row.answeredAt };
			groups.set(key, group);
		}
		group.observations.push({
			target: row.target,
			selected: row.selected,
			isCorrect: row.isCorrect
		});
		if (row.answeredAt >= group.lastAnsweredAt) {
			group.lastAnsweredAt = row.answeredAt;
			group.config = config;
		}
	}
	return groups;
}

/** Evidence for one context (its pool's targets get the prior when they have no attempts). */
export function contextEvidence(
	db: Db,
	userId: string,
	context: SkillContext,
	now: number
): ContextEvidence {
	const group = contextGroups(db, userId, now, { category: context.category }).get(
		contextKey(context)
	);
	return estimateContext(context.pool, group?.observations ?? []);
}
