/**
 * HTTP API contracts for `/api/v1` (roadmap §7.1). Request bodies are validated with Zod on the
 * server; responses are plain DTOs. Errors use `{ error: { code, message, details? } }`.
 */

import { z } from 'zod';
import type { AudioPattern } from '#lib/core/music/patterns.js';
import type {
	AnswerOption,
	Category,
	ExerciseConfig,
	StructureId,
	TrainingMode
} from '#lib/core/exercises/types.js';

// ---------------------------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------------------------

export const createSessionRequestSchema = z.strictObject({
	/** Client-generated idempotency key: retrying with the same key returns the same session. */
	requestId: z.uuid(),
	config: z.unknown()
});

/** Starts a run of a standardized assessment protocol (AG-033). */
export const createAssessmentRequestSchema = z.strictObject({
	requestId: z.uuid(),
	protocolId: z.string().min(1).max(64)
});

/**
 * Active-time checkpoint for one visit to a session page (AG-021, ADR 0009). `activeMs` is the
 * cumulative active time of that visit; repeated reports keep the maximum, so retries are safe.
 */
export const activityCheckpointSchema = z.strictObject({
	segmentId: z.uuid(),
	activeMs: z.int().min(0).max(86_400_000)
});
export type ActivityCheckpoint = z.infer<typeof activityCheckpointSchema>;

export const answerSubmissionSchema = z.strictObject({
	questionId: z.string().min(1).max(64),
	selectedAnswer: z.string().min(1).max(32),
	/** Active foreground time from the end of the first playback to the answer; null if unknown. */
	responseTimeMs: z.int().min(0).max(3_600_000).nullable(),
	/** Plays after the first one, before answering. */
	replayCount: z.int().min(0).max(10_000),
	/** Active-time checkpoint of the current visit, so the last answer also saves the duration. */
	activity: activityCheckpointSchema.optional()
});
export type AnswerSubmission = z.infer<typeof answerSubmissionSchema>;

export const finishSessionRequestSchema = z.strictObject({
	/** Final checkpoint of the visit that finishes the session. */
	activity: activityCheckpointSchema.optional()
});
export type FinishSessionRequest = z.infer<typeof finishSessionRequestSchema>;

export const SESSION_STATUSES = ['active', 'completed', 'incomplete', 'abandoned'] as const;

// ---------------------------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------------------------

export type SessionStatus = (typeof SESSION_STATUSES)[number];

export interface SessionDto {
	id: string;
	exerciseId: string;
	exerciseName: string;
	category: Category;
	mode: TrainingMode;
	status: SessionStatus;
	config: ExerciseConfig;
	startedAt: number;
	endedAt: number | null;
	/** Required scored answers; null = unlimited. */
	questionCount: number | null;
	answeredCount: number;
	/** Hidden (null) while an assessment is running: no score before completion (AG-034). */
	correctCount: number | null;
	/** Estimated active practice time (sum of checkpoints); null when never measured. */
	activeDurationMs: number | null;
	/** Protocol of an assessment session; null for practice. */
	assessmentProtocolId: string | null;
}

/** A question as the browser sees it: no target and no label that discloses it. */
export interface PublicQuestion {
	id: string;
	sessionId: string;
	sequence: number;
	prompt: string;
	category: Category;
	audio: AudioPattern;
	options: AnswerOption[];
}

/**
 * Why the adaptive scheduler chose a question's target (AG-039, AG-040). Disclosed only with the
 * answer result, since it names the target.
 */
export interface QuestionSelection {
	schedulerVersion: string;
	reason: 'balanced' | 'exploration' | 'weakness' | 'uncertainty';
	/** Smoothed accuracy and answers for the target in this context when it was chosen. */
	mean: number;
	attempts: number;
}

export interface AnswerResult {
	attemptId: string;
	questionId: string;
	isCorrect: boolean;
	selectedAnswer: StructureId;
	correctAnswer: StructureId;
	correctLabel: string;
	explanation: string;
	rootMidi: number;
	/** Adaptive sessions: why this target was chosen; null otherwise. */
	selection: QuestionSelection | null;
}

/**
 * Acknowledgment of an assessment answer: confirms what was saved without disclosing whether it
 * was correct (AG-034).
 */
export interface AnswerReceipt {
	attemptId: string;
	questionId: string;
	selectedAnswer: StructureId;
}

/** Practice answers return the result; assessment answers return a receipt only. */
export type AnswerResponse =
	| { result: AnswerResult; receipt?: never; session: SessionDto }
	| { receipt: AnswerReceipt; result?: never; session: SessionDto };

export interface SessionState {
	session: SessionDto;
	/**
	 * The latest question: unanswered (result and receipt null), or answered with its result
	 * (practice) or only a receipt (a running assessment).
	 */
	current: {
		question: PublicQuestion;
		result: AnswerResult | null;
		receipt: AnswerReceipt | null;
	} | null;
}

export type NextQuestionResponse =
	| { status: 'question'; question: PublicQuestion; session: SessionDto }
	| { status: 'complete'; session: SessionDto };

export interface AttemptSummary {
	questionId: string;
	sequence: number;
	target: StructureId;
	targetLabel: string;
	selected: StructureId;
	selectedLabel: string;
	isCorrect: boolean;
	responseTimeMs: number | null;
	replayCount: number;
	actualPlayback: string;
	rootMidi: number;
	answeredAt: number;
	/** The stored audio snapshot, for historical replay (never creates an attempt). */
	audio: AudioPattern;
	/** Short explanation of the correct answer. */
	explanation: string;
	/** Adaptive sessions: why this target was chosen; null otherwise. */
	selection: QuestionSelection | null;
}

export interface SessionSummary {
	session: SessionDto;
	/** Correct / answered; null when nothing was answered. */
	accuracy: number | null;
	perTarget: { id: StructureId; label: string; attempts: number; correct: number }[];
	attempts: AttemptSummary[];
	medianResponseTimeMs: number | null;
	responseTimeSamples: number;
	/** Questions that were issued but never answered (not scored, not wrong). */
	unansweredCount: number;
}

// ---------------------------------------------------------------------------------------------
// History (AG-022)
// ---------------------------------------------------------------------------------------------

export const HISTORY_PAGE_SIZE = 20;

export interface HistoryFilters {
	category?: Category;
	status?: SessionStatus;
	/** Inclusive local dates (YYYY-MM-DD) in the profile timezone. */
	from?: string;
	to?: string;
}

export interface HistoryItem extends SessionDto {
	/** Preset name, or null for a custom configuration. */
	presetName: string | null;
	accuracy: number | null;
}

export interface HistoryPage {
	items: HistoryItem[];
	filters: HistoryFilters;
	page: number;
	pageCount: number;
	total: number;
	timezone: string;
}

export interface ActivityResponse {
	activeDurationMs: number | null;
}

export type ApiErrorCode =
	| 'invalid_request'
	| 'invalid_config'
	| 'not_found'
	| 'conflict'
	| 'forbidden'
	/** The client cancelled the request before its body arrived (nothing was stored). */
	| 'client_closed'
	| 'internal';

export interface ApiErrorBody {
	error: {
		code: ApiErrorCode;
		message: string;
		details?: unknown;
		/** Correlates an unexpected error with the server log; contains no internals. */
		reference?: string;
	};
}
