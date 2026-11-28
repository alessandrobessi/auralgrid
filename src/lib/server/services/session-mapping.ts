/**
 * Mapping from stored session rows to DTOs, shared by the training and history services so a
 * session looks the same everywhere.
 */

import type { SessionDto, SessionStatus } from '#lib/contracts/api.js';
import type { ExerciseConfig } from '#lib/core/exercises/types.js';
import type { sessions } from '../db/schema.js';

export type SessionRow = typeof sessions.$inferSelect;

export function configOf(row: Pick<SessionRow, 'configJson'>): ExerciseConfig {
	return JSON.parse(row.configJson) as ExerciseConfig;
}

export function toSessionDto(
	row: SessionRow,
	exerciseName: string,
	counts: { answered: number; correct: number }
): SessionDto {
	const config = configOf(row);
	// A running assessment discloses no score (AG-034).
	const hidden = row.mode === 'assessment' && row.status === 'active';
	return {
		id: row.id,
		exerciseId: row.exerciseId,
		exerciseName,
		category: config.category,
		mode: row.mode as SessionDto['mode'],
		status: row.status as SessionStatus,
		config,
		startedAt: row.startedAt,
		endedAt: row.endedAt,
		questionCount: config.questionCount,
		answeredCount: counts.answered,
		correctCount: hidden ? null : counts.correct,
		activeDurationMs: row.activeDurationMs,
		assessmentProtocolId: row.assessmentProtocolId
	};
}
