import type { ApiErrorCode } from '#lib/contracts/api.js';

const STATUS: Record<ApiErrorCode, number> = {
	invalid_request: 400,
	invalid_config: 400,
	client_closed: 400,
	forbidden: 403,
	not_found: 404,
	conflict: 409,
	internal: 500
};

/** An expected failure with a safe, user-facing message (no SQL or stack details). */
export class ServiceError extends Error {
	override readonly name = 'ServiceError';
	readonly status: number;

	constructor(
		readonly code: ApiErrorCode,
		message: string,
		readonly details?: unknown
	) {
		super(message);
		this.status = STATUS[code];
	}
}

export const notFound = (what: string) => new ServiceError('not_found', `${what} not found`);
export const conflict = (message: string, details?: unknown) =>
	new ServiceError('conflict', message, details);
export const invalid = (message: string, details?: unknown) =>
	new ServiceError('invalid_request', message, details);
