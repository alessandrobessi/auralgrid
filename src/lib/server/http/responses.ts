/**
 * Helpers for JSON API endpoints: safe error DTOs and validated request bodies (roadmap §7.1).
 */

import type { z } from 'zod';
import type { ApiErrorBody } from '#lib/contracts/api.js';
import { ServiceError } from '../services/errors.js';

export function errorResponse(error: unknown): Response {
	if (error instanceof ServiceError) {
		const body: ApiErrorBody = {
			error: {
				code: error.code,
				message: error.message,
				...(error.details === undefined ? {} : { details: error.details })
			}
		};
		return Response.json(body, { status: error.status });
	}
	console.error('[auralgrid] Unexpected API error', error);
	const body: ApiErrorBody = {
		error: { code: 'internal', message: 'An unexpected error occurred' }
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
export async function handleApi(fn: () => Response | Promise<Response>): Promise<Response> {
	try {
		return await fn();
	} catch (error) {
		return errorResponse(error);
	}
}
