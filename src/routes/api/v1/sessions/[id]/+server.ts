import { app } from '#lib/server/app.js';
import { handleApi } from '#lib/server/http/responses.js';
import type { RequestHandler } from './$types';

/** Session status, configuration, score, and the current question or last result. */
export const GET: RequestHandler = (event) =>
	handleApi(event, () =>
		Response.json(app().training.getSessionState(event.locals.userId, event.params.id))
	);
