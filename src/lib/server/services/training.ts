/**
 * Training service: session lifecycle, question issuing, and answer recording
 * (roadmap §4.3, §6.3, §7.1; ADR 0003).
 *
 * Every operation that reads and then writes runs in an IMMEDIATE transaction, so concurrent
 * requests are serialized by SQLite. Unique constraints are a second line of defence against
 * duplicate questions and attempts.
 */

import { randomInt as cryptoRandomInt, randomUUID } from 'node:crypto';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { parseExerciseConfig } from '#lib/contracts/exercise-config.js';
import type {
	ActivityCheckpoint,
	ActivityResponse,
	AnswerResponse,
	AnswerResult,
	AnswerSubmission,
	AttemptSummary,
	FinishSessionRequest,
	NextQuestionResponse,
	PublicQuestion,
	SessionDto,
	SessionState,
	SessionStatus,
	SessionSummary
} from '#lib/contracts/api.js';
import { accuracy, median } from '#lib/core/analytics/stats.js';
import { generateQuestion, getExercise } from '#lib/core/exercises/registry.js';
import { selectBalancedTarget } from '#lib/core/exercises/scheduler.js';
import type { AnswerOption, ExerciseConfig } from '#lib/core/exercises/types.js';
import type { AudioPattern } from '#lib/core/music/patterns.js';
import { seededRng, type Rng } from '#lib/core/random.js';
import type { AppDatabase } from '../db/connection.js';
import {
	attempts,
	exerciseDefinitions,
	questions,
	sessionActivity,
	sessions
} from '../db/schema.js';
import { conflict, invalid, notFound, ServiceError } from './errors.js';
import { configOf, toSessionDto as mapSession, type SessionRow } from './session-mapping.js';

type Tx = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];
type Db = AppDatabase | Tx;
type QuestionRow = typeof questions.$inferSelect;
type AttemptRow = typeof attempts.$inferSelect;

export interface TrainingDependencies {
	db: AppDatabase;
	now?: () => number;
	/** Creates the random source for one question. Default: securely seeded. */
	createRng?: () => Rng;
	createId?: () => string;
}

export interface CreateSessionInput {
	requestId: string;
	config: unknown;
}

const IMMEDIATE = { behavior: 'immediate' } as const;

export function createTrainingService(deps: TrainingDependencies) {
	const { db } = deps;
	const now = deps.now ?? (() => Date.now());
	const createRng = deps.createRng ?? (() => seededRng(cryptoRandomInt(0, 2 ** 32 - 1)));
	const createId = deps.createId ?? (() => randomUUID());

	// -------------------------------------------------------------------------------------------
	// Reads
	// -------------------------------------------------------------------------------------------

	function loadSession(tx: Db, userId: string, sessionId: string): SessionRow {
		const row = tx
			.select()
			.from(sessions)
			.where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
			.get();
		if (!row) throw notFound('Session');
		return row;
	}

	function counts(tx: Db, sessionId: string) {
		const row = tx
			.select({
				answered: sql<number>`count(${attempts.id})`,
				correct: sql<number>`coalesce(sum(${attempts.isCorrect}), 0)`
			})
			.from(questions)
			.innerJoin(attempts, eq(attempts.questionId, questions.id))
			.where(eq(questions.sessionId, sessionId))
			.get();
		return { answered: row?.answered ?? 0, correct: row?.correct ?? 0 };
	}

	function exerciseName(tx: Db, exerciseId: string): string {
		return (
			tx
				.select({ name: exerciseDefinitions.name })
				.from(exerciseDefinitions)
				.where(eq(exerciseDefinitions.id, exerciseId))
				.get()?.name ?? exerciseId
		);
	}

	function toSessionDto(tx: Db, row: SessionRow): SessionDto {
		return mapSession(row, exerciseName(tx, row.exerciseId), counts(tx, row.id));
	}

	function toPublicQuestion(row: QuestionRow, config: ExerciseConfig): PublicQuestion {
		return {
			id: row.id,
			sessionId: row.sessionId,
			sequence: row.sequence,
			prompt: getExercise(config.exerciseId)?.prompt ?? 'What do you hear?',
			category: config.category,
			audio: JSON.parse(row.audioJson) as AudioPattern,
			options: JSON.parse(row.optionsJson) as AnswerOption[]
		};
	}

	function labelOf(question: QuestionRow, id: string): string {
		const options = JSON.parse(question.optionsJson) as AnswerOption[];
		return options.find((option) => option.id === id)?.label ?? id;
	}

	function toResult(
		question: QuestionRow,
		attempt: AttemptRow,
		config: ExerciseConfig
	): AnswerResult {
		return {
			attemptId: attempt.id,
			questionId: question.id,
			isCorrect: attempt.isCorrect,
			selectedAnswer: attempt.selectedAnswerId,
			correctAnswer: question.targetId,
			correctLabel: labelOf(question, question.targetId),
			explanation: getExercise(config.exerciseId)?.explain(question.targetId) ?? '',
			rootMidi: question.rootMidi
		};
	}

	function latestQuestion(tx: Db, sessionId: string) {
		return tx
			.select()
			.from(questions)
			.leftJoin(attempts, eq(attempts.questionId, questions.id))
			.where(eq(questions.sessionId, sessionId))
			.orderBy(desc(questions.sequence))
			.limit(1)
			.get();
	}

	/**
	 * Stores a checkpoint (keeping the maximum per visit) and refreshes the cached session total.
	 * A visit cannot have been active for longer than the session has existed.
	 */
	function applyCheckpoint(tx: Db, session: SessionRow, checkpoint: ActivityCheckpoint): number {
		const at = now();
		const activeMs = Math.min(checkpoint.activeMs, Math.max(0, at - session.startedAt));
		tx.insert(sessionActivity)
			.values({ sessionId: session.id, segmentId: checkpoint.segmentId, activeMs, updatedAt: at })
			.onConflictDoUpdate({
				target: [sessionActivity.sessionId, sessionActivity.segmentId],
				set: {
					activeMs: sql`max(${sessionActivity.activeMs}, excluded.active_ms)`,
					updatedAt: at
				}
			})
			.run();
		const total =
			tx
				.select({ total: sql<number>`sum(${sessionActivity.activeMs})` })
				.from(sessionActivity)
				.where(eq(sessionActivity.sessionId, session.id))
				.get()?.total ?? 0;
		tx.update(sessions).set({ activeDurationMs: total }).where(eq(sessions.id, session.id)).run();
		return total;
	}

	// -------------------------------------------------------------------------------------------
	// Operations
	// -------------------------------------------------------------------------------------------

	/** Creates a practice session. The same request ID returns the same session. */
	function createSession(
		userId: string,
		input: CreateSessionInput
	): { session: SessionDto; created: boolean } {
		const parsed = parseExerciseConfig(input.config);
		if (!parsed.success) {
			throw new ServiceError('invalid_config', 'The exercise configuration is invalid', {
				problems: parsed.problems
			});
		}
		const config = parsed.config;
		const configJson = JSON.stringify(config);
		const definition = getExercise(config.exerciseId)!;

		return db.transaction((tx) => {
			const existing = tx
				.select()
				.from(sessions)
				.where(and(eq(sessions.userId, userId), eq(sessions.creationRequestId, input.requestId)))
				.get();
			if (existing) {
				if (existing.configJson !== configJson) {
					throw conflict('This request ID was already used for a different configuration');
				}
				return { session: toSessionDto(tx, existing), created: false };
			}
			const row: SessionRow = {
				id: createId(),
				userId,
				exerciseId: config.exerciseId,
				exerciseVersion: definition.version,
				mode: config.mode,
				configJson,
				status: 'active',
				startedAt: now(),
				endedAt: null,
				activeDurationMs: null,
				creationRequestId: input.requestId
			};
			tx.insert(sessions).values(row).run();
			return { session: toSessionDto(tx, row), created: true };
		}, IMMEDIATE);
	}

	function getSessionState(userId: string, sessionId: string): SessionState {
		return db.transaction((tx) => {
			const session = loadSession(tx, userId, sessionId);
			const config = configOf(session);
			const latest = latestQuestion(tx, sessionId);
			return {
				session: toSessionDto(tx, session),
				current: latest
					? {
							question: toPublicQuestion(latest.questions, config),
							result: latest.attempts ? toResult(latest.questions, latest.attempts, config) : null
						}
					: null
			};
		});
	}

	/**
	 * Returns the outstanding question, creates the next one, or reports completion. Idempotent
	 * while a question is unanswered.
	 */
	function nextQuestion(userId: string, sessionId: string): NextQuestionResponse {
		return db.transaction((tx) => {
			const session = loadSession(tx, userId, sessionId);
			if (session.status === 'completed') {
				return { status: 'complete', session: toSessionDto(tx, session) };
			}
			if (session.status !== 'active') throw conflict('This session has ended');

			const config = configOf(session);
			const latest = latestQuestion(tx, sessionId);
			if (latest && !latest.attempts) {
				return {
					status: 'question',
					question: toPublicQuestion(latest.questions, config),
					session: toSessionDto(tx, session)
				};
			}

			const { answered } = counts(tx, sessionId);
			if (config.questionCount !== null && answered >= config.questionCount) {
				return { status: 'complete', session: toSessionDto(tx, session) };
			}

			const issued = tx
				.select({ target: questions.targetId })
				.from(questions)
				.where(eq(questions.sessionId, sessionId))
				.orderBy(asc(questions.sequence))
				.all()
				.map((row) => row.target);
			const rng = createRng();
			const target = selectBalancedTarget(config.answerPool, issued, rng);
			const generated = generateQuestion(config, { target, rng });

			const row: QuestionRow = {
				id: createId(),
				sessionId,
				sequence: (latest?.questions.sequence ?? 0) + 1,
				targetId: generated.target,
				rootMidi: generated.rootMidi,
				actualPlayback: generated.actualPlayback,
				audioJson: JSON.stringify(generated.audio),
				optionsJson: JSON.stringify(generated.options),
				generatorVersion: generated.generatorVersion,
				catalogVersion: generated.catalogVersion,
				issuedAt: now()
			};
			tx.insert(questions).values(row).run();
			return {
				status: 'question',
				question: toPublicQuestion(row, config),
				session: toSessionDto(tx, session)
			};
		}, IMMEDIATE);
	}

	/**
	 * Records the one scored answer for a question. Re-submitting the same answer returns the
	 * original result; a different answer for an answered question is a conflict.
	 */
	function submitAnswer(
		userId: string,
		sessionId: string,
		submission: AnswerSubmission
	): AnswerResponse {
		return db.transaction((tx) => {
			const session = loadSession(tx, userId, sessionId);
			const config = configOf(session);
			const question = tx
				.select()
				.from(questions)
				.where(and(eq(questions.id, submission.questionId), eq(questions.sessionId, sessionId)))
				.get();
			if (!question) throw notFound('Question');

			const existing = tx.select().from(attempts).where(eq(attempts.questionId, question.id)).get();
			if (existing) {
				if (existing.selectedAnswerId !== submission.selectedAnswer) {
					throw conflict('This question has already been answered with a different option', {
						result: toResult(question, existing, config)
					});
				}
				return {
					result: toResult(question, existing, config),
					session: toSessionDto(tx, session)
				};
			}

			if (session.status !== 'active') throw conflict('This session has ended');
			if (submission.activity) {
				session.activeDurationMs = applyCheckpoint(tx, session, submission.activity);
			}
			const options = JSON.parse(question.optionsJson) as AnswerOption[];
			if (!options.some((option) => option.id === submission.selectedAnswer)) {
				throw invalid('The selected answer is not one of the options for this question');
			}

			const attempt: AttemptRow = {
				id: createId(),
				questionId: question.id,
				selectedAnswerId: submission.selectedAnswer,
				isCorrect: submission.selectedAnswer === question.targetId,
				responseTimeMs: submission.responseTimeMs,
				replayCount: submission.replayCount,
				answeredAt: now()
			};
			tx.insert(attempts).values(attempt).run();

			let updated = session;
			if (config.questionCount !== null && counts(tx, sessionId).answered >= config.questionCount) {
				updated = { ...session, status: 'completed', endedAt: attempt.answeredAt };
				tx.update(sessions)
					.set({ status: updated.status, endedAt: updated.endedAt })
					.where(eq(sessions.id, sessionId))
					.run();
			}
			return { result: toResult(question, attempt, config), session: toSessionDto(tx, updated) };
		}, IMMEDIATE);
	}

	/**
	 * Ends a session (idempotent). Finite sessions finished early are `incomplete`; unlimited
	 * sessions with answers are `completed`; sessions without answers are `abandoned`.
	 */
	function finishSession(
		userId: string,
		sessionId: string,
		request: FinishSessionRequest = {}
	): SessionDto {
		return db.transaction((tx) => {
			const session = loadSession(tx, userId, sessionId);
			if (session.status !== 'active') return toSessionDto(tx, session);
			if (request.activity) {
				session.activeDurationMs = applyCheckpoint(tx, session, request.activity);
			}

			const config = configOf(session);
			const { answered } = counts(tx, sessionId);
			const status: SessionStatus =
				answered === 0
					? 'abandoned'
					: config.questionCount === null || answered >= config.questionCount
						? 'completed'
						: 'incomplete';
			const updated: SessionRow = { ...session, status, endedAt: now() };
			tx.update(sessions)
				.set({ status: updated.status, endedAt: updated.endedAt })
				.where(eq(sessions.id, sessionId))
				.run();
			return toSessionDto(tx, updated);
		}, IMMEDIATE);
	}

	/**
	 * Records an active-time checkpoint for an active session (idempotent per visit). Checkpoints
	 * for ended sessions are refused with a conflict: the final one is sent with `finish`.
	 */
	function recordActivity(
		userId: string,
		sessionId: string,
		checkpoint: ActivityCheckpoint
	): ActivityResponse {
		return db.transaction((tx) => {
			const session = loadSession(tx, userId, sessionId);
			if (session.status !== 'active') throw conflict('This session has ended');
			return { activeDurationMs: applyCheckpoint(tx, session, checkpoint) };
		}, IMMEDIATE);
	}

	function getSessionSummary(userId: string, sessionId: string): SessionSummary {
		return db.transaction((tx) => {
			const session = toSessionDto(tx, loadSession(tx, userId, sessionId));
			const rows = tx
				.select()
				.from(questions)
				.innerJoin(attempts, eq(attempts.questionId, questions.id))
				.where(eq(questions.sessionId, sessionId))
				.orderBy(asc(questions.sequence))
				.all();

			const definition = getExercise(session.exerciseId);
			const answered: AttemptSummary[] = rows.map(({ questions: q, attempts: a }) => ({
				questionId: q.id,
				sequence: q.sequence,
				target: q.targetId,
				targetLabel: labelOf(q, q.targetId),
				selected: a.selectedAnswerId,
				selectedLabel: labelOf(q, a.selectedAnswerId),
				isCorrect: a.isCorrect,
				responseTimeMs: a.responseTimeMs,
				replayCount: a.replayCount,
				actualPlayback: q.actualPlayback,
				rootMidi: q.rootMidi,
				answeredAt: a.answeredAt,
				audio: JSON.parse(q.audioJson) as AudioPattern,
				explanation: definition?.explain(q.targetId) ?? ''
			}));
			const issued =
				tx
					.select({ n: sql<number>`count(*)` })
					.from(questions)
					.where(eq(questions.sessionId, sessionId))
					.get()?.n ?? 0;

			const labels = new Map(definition?.structures.map((s) => [s.id, s.label]) ?? []);
			for (const a of answered) labels.set(a.target, a.targetLabel);
			const perTarget = session.config.answerPool.map((id) => {
				const forTarget = answered.filter((a) => a.target === id);
				return {
					id,
					label: labels.get(id) ?? id,
					attempts: forTarget.length,
					correct: forTarget.filter((a) => a.isCorrect).length
				};
			});

			const times = answered.map((a) => a.responseTimeMs);
			return {
				session,
				accuracy: accuracy(session.correctCount, session.answeredCount),
				perTarget,
				attempts: answered,
				medianResponseTimeMs: median(times),
				responseTimeSamples: times.filter((t) => t !== null).length,
				unansweredCount: issued - answered.length
			};
		});
	}

	/** Active sessions, most recent first (for Resume). */
	function listActiveSessions(userId: string, limit = 20): SessionDto[] {
		return db.transaction((tx) =>
			tx
				.select()
				.from(sessions)
				.where(and(eq(sessions.userId, userId), eq(sessions.status, 'active')))
				.orderBy(desc(sessions.startedAt))
				.limit(limit)
				.all()
				.map((row) => toSessionDto(tx, row))
		);
	}

	return {
		createSession,
		getSessionState,
		nextQuestion,
		submitAnswer,
		finishSession,
		recordActivity,
		getSessionSummary,
		listActiveSessions
	};
}

export type TrainingService = ReturnType<typeof createTrainingService>;
