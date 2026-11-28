/**
 * Assessment overview and trends (roadmap §9.3, AG-035; ADR 0012).
 *
 * Only completed runs enter the trend, grouped by protocol ID (which includes the version), so
 * versions are never mixed. The weekly result is the first completed run of each local week.
 */

import { and, asc, eq, isNotNull } from 'drizzle-orm';
import type { AssessmentOverview, ProtocolOverview } from '#lib/contracts/assessments.js';
import { median } from '#lib/core/analytics/stats.js';
import {
	ASSESSMENT_PROTOCOLS,
	chanceLevel,
	currentWeek,
	weeklyResults,
	type AssessmentRun
} from '#lib/core/assessments/protocols.js';
import type { AppDatabase } from '../db/connection.js';
import { attempts, questions, sessions } from '../db/schema.js';

export function createAssessmentService({
	db,
	now = Date.now
}: {
	db: AppDatabase;
	now?: () => number;
}) {
	function overview(userId: string, timezone: string): AssessmentOverview {
		return db.transaction((tx) => {
			const sessionRows = tx
				.select({
					id: sessions.id,
					protocolId: sessions.assessmentProtocolId,
					status: sessions.status,
					endedAt: sessions.endedAt,
					startedAt: sessions.startedAt
				})
				.from(sessions)
				.where(and(eq(sessions.userId, userId), isNotNull(sessions.assessmentProtocolId)))
				.orderBy(asc(sessions.startedAt))
				.all();
			const attemptRows = tx
				.select({
					sessionId: questions.sessionId,
					isCorrect: attempts.isCorrect,
					responseTimeMs: attempts.responseTimeMs
				})
				.from(attempts)
				.innerJoin(questions, eq(questions.id, attempts.questionId))
				.innerJoin(sessions, eq(sessions.id, questions.sessionId))
				.where(
					and(
						eq(sessions.userId, userId),
						eq(sessions.status, 'completed'),
						isNotNull(sessions.assessmentProtocolId)
					)
				)
				.all();

			const bySession = new Map<string, typeof attemptRows>();
			for (const row of attemptRows) {
				let list = bySession.get(row.sessionId);
				if (!list) bySession.set(row.sessionId, (list = []));
				list.push(row);
			}

			const week = currentWeek(now(), timezone);
			const protocols: ProtocolOverview[] = ASSESSMENT_PROTOCOLS.map((protocol) => {
				const own = sessionRows.filter((row) => row.protocolId === protocol.id);
				const runs: AssessmentRun[] = own
					.filter((row) => row.status === 'completed' && row.endedAt !== null)
					.map((row) => {
						const answers = bySession.get(row.id) ?? [];
						const times = answers.map((a) => a.responseTimeMs);
						return {
							sessionId: row.id,
							protocolId: protocol.id,
							endedAt: row.endedAt!,
							attempts: answers.length,
							correct: answers.filter((a) => a.isCorrect).length,
							medianResponseMs: median(times),
							responseSamples: times.filter((t) => t !== null).length
						};
					})
					.filter((run) => run.attempts > 0);
				const weekly = weeklyResults(runs, timezone);
				return {
					id: protocol.id,
					version: protocol.version,
					name: protocol.name,
					description: protocol.description,
					category: protocol.category,
					items: protocol.blueprint.length,
					options: protocol.config.answerPool.length,
					chance: chanceLevel(protocol),
					activeSessionId: own.findLast((row) => row.status === 'active')?.id ?? null,
					thisWeek: weekly.find((result) => result.week === week.start) ?? null,
					weekly,
					completedRuns: runs.length,
					incompleteRuns: own.filter((row) => row.status === 'incomplete').length
				};
			});
			return { timezone, weekStart: week.start, protocols };
		});
	}

	return { overview };
}

export type AssessmentService = ReturnType<typeof createAssessmentService>;
