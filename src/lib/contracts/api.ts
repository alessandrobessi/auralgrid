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

export const answerSubmissionSchema = z.strictObject({
	questionId: z.string().min(1).max(64),
	selectedAnswer: z.string().min(1).max(32),
	/** Active foreground time from the end of the first playback to the answer; null if unknown. */
	responseTimeMs: z.int().min(0).max(3_600_000).nullable(),
	/** Plays after the first one, before answering. */
	replayCount: z.int().min(0).max(10_000)
});
export type AnswerSubmission = z.infer<typeof answerSubmissionSchema>;

export const finishSessionRequestSchema = z.strictObject({
	activeDurationMs: z.int().min(0).max(86_400_000).nullable().optional()
});
export type FinishSessionRequest = z.infer<typeof finishSessionRequestSchema>;

// ---------------------------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------------------------

export type SessionStatus = 'active' | 'completed' | 'incomplete' | 'abandoned';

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
	correctCount: number;
	activeDurationMs: number | null;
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

export interface AnswerResult {
	attemptId: string;
	questionId: string;
	isCorrect: boolean;
	selectedAnswer: StructureId;
	correctAnswer: StructureId;
	correctLabel: string;
	explanation: string;
	rootMidi: number;
}

export interface AnswerResponse {
	result: AnswerResult;
	session: SessionDto;
}

export interface SessionState {
	session: SessionDto;
	/** The latest question: unanswered (result null) or answered with its result. */
	current: { question: PublicQuestion; result: AnswerResult | null } | null;
}

export type NextQuestionResponse =
	| { status: 'question'; question: PublicQuestion; session: SessionDto }
	| { status: 'complete'; session: SessionDto };

export interface AttemptSummary {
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
}

export interface SessionSummary {
	session: SessionDto;
	/** Correct / answered; null when nothing was answered. */
	accuracy: number | null;
	perTarget: { id: StructureId; label: string; attempts: number; correct: number }[];
	attempts: AttemptSummary[];
	medianResponseTimeMs: number | null;
	responseTimeSamples: number;
}

export type ApiErrorCode =
	'invalid_request' | 'invalid_config' | 'not_found' | 'conflict' | 'forbidden' | 'internal';

export interface ApiErrorBody {
	error: { code: ApiErrorCode; message: string; details?: unknown };
}
