import { finishSessionRequestSchema } from '#lib/contracts/api.js';
import { app } from '#lib/server/app.js';
import { handleApi, readJson } from '#lib/server/http/responses.js';
import type { RequestHandler } from './$types';

/** Ends the session and returns its final state. Idempotent. */
export const POST: RequestHandler = ({ params, locals, request }) =>
	handleApi(async () => {
		const body = await readJson(request, finishSessionRequestSchema);
		return Response.json(app().training.finishSession(locals.userId, params.id, body));
	});
