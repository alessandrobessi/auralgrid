import { app } from '#lib/server/app.js';
import { handleApi } from '#lib/server/http/responses.js';
import type { RequestHandler } from './$types';

/** Session status, configuration, score, and the current question or last result. */
export const GET: RequestHandler = ({ params, locals }) =>
	handleApi(() => Response.json(app().training.getSessionState(locals.userId, params.id)));
