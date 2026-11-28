/**
 * Typed client for the training API (`/api/v1`). All requests are same-origin JSON.
 */

import type {
	ActivityCheckpoint,
	ActivityResponse,
	AnswerResponse,
	AnswerSubmission,
	ApiErrorBody,
	FinishSessionRequest,
	NextQuestionResponse,
	SessionDto,
	SessionState
} from '#lib/contracts/api.js';
import type { ExerciseConfig } from '#lib/core/exercises/types.js';

export class ApiError extends Error {
	override readonly name = 'ApiError';
	constructor(
		/** HTTP status, or 0 when the request did not reach the server. */
		readonly status: number,
		readonly code: string,
		message: string,
		readonly details?: unknown,
		/** Server log reference of an unexpected error. */
		readonly reference?: string
	) {
		super(message);
	}
}

export interface TrainingApi {
	createSession(requestId: string, config: ExerciseConfig): Promise<SessionDto>;
	createAssessment(requestId: string, protocolId: string): Promise<SessionDto>;
	getSession(sessionId: string): Promise<SessionState>;
	next(sessionId: string): Promise<NextQuestionResponse>;
	answer(sessionId: string, submission: AnswerSubmission): Promise<AnswerResponse>;
	finish(sessionId: string, request?: FinishSessionRequest): Promise<SessionDto>;
	/** Reports active time. `keepalive` lets the request finish while the page unloads. */
	activity(
		sessionId: string,
		checkpoint: ActivityCheckpoint,
		options?: { keepalive?: boolean }
	): Promise<ActivityResponse>;
}

export function createTrainingApi(fetchFn: typeof fetch = fetch, base = '/api/v1'): TrainingApi {
	async function call<T>(
		method: 'GET' | 'POST',
		path: string,
		body?: unknown,
		keepalive = false
	): Promise<T> {
		let response: Response;
		try {
			response = await fetchFn(`${base}${path}`, {
				method,
				headers: body === undefined ? undefined : { 'content-type': 'application/json' },
				body: body === undefined ? undefined : JSON.stringify(body),
				...(keepalive ? { keepalive: true } : {})
			});
		} catch (cause) {
			throw new ApiError(0, 'network', 'The server could not be reached', cause);
		}
		const payload: unknown = await response.json().catch(() => null);
		if (!response.ok) {
			const error = (payload as ApiErrorBody | null)?.error;
			throw new ApiError(
				response.status,
				error?.code ?? 'internal',
				error?.message ?? `Request failed with status ${response.status}`,
				error?.details,
				error?.reference
			);
		}
		return payload as T;
	}

	return {
		createSession: (requestId, config) => call('POST', '/sessions', { requestId, config }),
		createAssessment: (requestId, protocolId) =>
			call('POST', '/assessments', { requestId, protocolId }),
		getSession: (id) => call('GET', `/sessions/${encodeURIComponent(id)}`),
		next: (id) => call('POST', `/sessions/${encodeURIComponent(id)}/next`, {}),
		answer: (id, submission) =>
			call('POST', `/sessions/${encodeURIComponent(id)}/answers`, submission),
		finish: (id, request = {}) =>
			call('POST', `/sessions/${encodeURIComponent(id)}/finish`, request),
		activity: (id, checkpoint, options = {}) =>
			call(
				'POST',
				`/sessions/${encodeURIComponent(id)}/activity`,
				checkpoint,
				options.keepalive ?? false
			)
	};
}
