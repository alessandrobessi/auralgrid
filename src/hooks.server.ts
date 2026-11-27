import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { app, initializeApp } from '#lib/server/app.js';
import type { ApiErrorBody } from '#lib/contracts/api.js';
import { isAllowedOrigin } from '#lib/server/http/origin.js';

/** Opens and migrates the database once, before the server accepts requests. */
export const init: ServerInit = () => {
	initializeApp();
};

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const handle: Handle = async ({ event, resolve }) => {
	// Browser mutations of the API must come from this origin (roadmap §7.1, §11).
	if (MUTATING.has(event.request.method) && event.url.pathname.startsWith('/api/')) {
		if (!isAllowedOrigin(event.request.headers.get('origin'), event.url)) {
			const body: ApiErrorBody = {
				error: { code: 'forbidden', message: 'Cross-origin requests are not allowed' }
			};
			return Response.json(body, { status: 403 });
		}
	}

	event.locals.userId = app().userId;
	return resolve(event);
};

/** Logs unexpected errors. The browser receives SvelteKit's safe defaults, never internals. */
export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind === 'unknown') {
		console.error(`[auralgrid] Unexpected error on ${event.url.pathname}`, error);
	}
};
