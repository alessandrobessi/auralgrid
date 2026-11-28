import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { app, initializeApp } from '#lib/server/app.js';
import type { ApiErrorBody } from '#lib/contracts/api.js';
import type { Theme } from '#lib/contracts/settings.js';
import { isAllowedOrigin } from '#lib/server/http/origin.js';
import { errorReference, log } from '#lib/server/log.js';

/** Opens and migrates the database once, before the server accepts requests. */
export const init: ServerInit = () => {
	initializeApp();
};

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const THEME_PLACEHOLDER = '%auralgrid.theme%';

function savedTheme(userId: string): Theme {
	try {
		return app().settings.getSettings(userId).theme;
	} catch (error) {
		log('warn', 'Could not read the theme preference; using the system theme', {}, error);
		return 'system';
	}
}

export const handle: Handle = async ({ event, resolve }) => {
	// Mutations (API requests and form actions) must come from this origin (roadmap §7.1, §11).
	// This replaces SvelteKit's scheme-sensitive form check (ADR 0009).
	if (MUTATING.has(event.request.method)) {
		const headers = event.request.headers;
		if (!isAllowedOrigin(headers.get('origin'), event.url, headers.get('content-type'))) {
			log('warn', 'Cross-origin request refused', {
				method: event.request.method,
				path: event.url.pathname
			});
			const message = 'Cross-origin requests are not allowed';
			if (event.url.pathname.startsWith('/api/')) {
				const body: ApiErrorBody = { error: { code: 'forbidden', message } };
				return Response.json(body, { status: 403 });
			}
			return new Response(message, { status: 403 });
		}
	}

	const userId = app().userId;
	event.locals.userId = userId;
	let theme: Theme | undefined;
	// The saved theme is rendered into <html data-theme> so the page never flashes another theme.
	return resolve(event, {
		transformPageChunk: ({ html }) => {
			if (!html.includes(THEME_PLACEHOLDER)) return html;
			theme ??= savedTheme(userId);
			return html.replace(THEME_PLACEHOLDER, theme);
		}
	});
};

/**
 * Logs unexpected errors with a short reference. The browser receives a generic message and the
 * reference, never the error itself.
 */
export const handleError: HandleServerError = ({ kind, error, event }) => {
	if (kind !== 'unknown') return;
	const reference = errorReference();
	log(
		'error',
		'Unexpected error',
		{ method: event.request.method, path: event.url.pathname, reference },
		error
	);
	return { message: 'An unexpected error occurred', reference };
};
