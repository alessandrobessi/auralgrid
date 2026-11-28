import { activityCheckpointSchema } from '#lib/contracts/api.js';
import { app } from '#lib/server/app.js';
import { handleApi, readJson } from '#lib/server/http/responses.js';
import type { RequestHandler } from './$types';

/** Records an active-time checkpoint for one visit to an active session. Idempotent. */
export const POST: RequestHandler = (event) =>
	handleApi(event, async () => {
		const checkpoint = await readJson(event.request, activityCheckpointSchema);
		return Response.json(
			app().training.recordActivity(event.locals.userId, event.params.id, checkpoint)
		);
	});
