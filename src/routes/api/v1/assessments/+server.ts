import { createAssessmentRequestSchema } from '#lib/contracts/api.js';
import { app } from '#lib/server/app.js';
import { handleApi, readJson } from '#lib/server/http/responses.js';
import type { RequestHandler } from './$types';

/**
 * Starts a run of an assessment protocol (AG-033). The configuration comes from the stored
 * protocol. Idempotent per `requestId`: 201 when created, 200 when it already existed.
 */
export const POST: RequestHandler = (event) =>
	handleApi(event, async () => {
		const body = await readJson(event.request, createAssessmentRequestSchema);
		const { session, created } = app().training.createAssessment(event.locals.userId, body);
		return Response.json(session, { status: created ? 201 : 200 });
	});
