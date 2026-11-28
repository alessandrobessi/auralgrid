/**
 * Helpers for JSON API endpoints: safe error DTOs, validated request bodies, and logging
 * (roadmap §7.1, AG-024).
 */

import type { z } from 'zod';
import type { ApiErrorBody } from '#lib/contracts/api.js';
import { errorReference, log } from '../log.js';
import { ServiceError } from '../services/errors.js';

export interface RequestInfo {
	method: string;
	path: string;
}

/**
 * Converts an error into the API error format. Expected failures (`ServiceError`) keep their safe
 * message; anything else becomes a generic 500 with a reference, and the full error is logged.
 */
export function errorResponse(error: unknown, request?: RequestInfo): Response {
	if (error instanceof ServiceError) {
		log(error.status >= 500 ? 'error' : 'info', 'API request rejected', {
			method: request?.method,
			path: request?.path,
			status: error.status,
			code: error.code,
			message: error.message
		});
		const body: ApiErrorBody = {
			error: {
				code: error.code,
				message: error.message,
				...(error.details === undefined ? {} : { details: error.details })
			}
		};
		return Response.json(body, { status: error.status });
	}
	const reference = errorReference();
	log(
		'error',
		'Unexpected API error',
		{ method: request?.method, path: request?.path, reference },
		error
	);
	const body: ApiErrorBody = {
		error: {
			code: 'internal',
			message: 'An unexpected error occurred. Your previous answers are saved.',
			reference
		}
	};
	return Response.json(body, { status: 500 });
}

/** Parses a JSON body; an empty body is treated as `{}`. Throws `ServiceError` (400) if invalid. */
export async function readJson<T extends z.ZodType>(
	request: Request,
	schema: T
): Promise<z.infer<T>> {
	const text = await request.text();
	let data: unknown = {};
	if (text.trim() !== '') {
		try {
			data = JSON.parse(text);
		} catch {
			throw new ServiceError('invalid_request', 'The request body is not valid JSON');
		}
	}
	const parsed = schema.safeParse(data);
	if (!parsed.success) {
		throw new ServiceError('invalid_request', 'The request body is invalid', {
			problems: parsed.error.issues.map((issue) =>
				issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message
			)
		});
	}
	return parsed.data;
}

/** Runs a handler and converts thrown errors into the API error format. */
export async function handleApi(
	event: { request: Request; url: URL },
	fn: () => Response | Promise<Response>
): Promise<Response> {
	try {
		return await fn();
	} catch (error) {
		return errorResponse(error, { method: event.request.method, path: event.url.pathname });
	}
}
