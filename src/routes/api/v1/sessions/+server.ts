import { createSessionRequestSchema } from '#lib/contracts/api.js';
import { app } from '#lib/server/app.js';
import { handleApi, readJson } from '#lib/server/http/responses.js';
import type { RequestHandler } from './$types';

/** Creates a session. Idempotent per `requestId`: 201 when created, 200 when it already existed. */
export const POST: RequestHandler = (event) =>
	handleApi(event, async () => {
		const body = await readJson(event.request, createSessionRequestSchema);
		const { session, created } = app().training.createSession(event.locals.userId, body);
		return Response.json(session, { status: created ? 201 : 200 });
	});
