import { z } from 'zod';
import { app } from '#lib/server/app.js';
import { handleApi, readJson } from '#lib/server/http/responses.js';
import type { RequestHandler } from './$types';

/** The outstanding or next question, or an explicit completion state. Idempotent. */
export const POST: RequestHandler = (event) =>
	handleApi(event, async () => {
		await readJson(event.request, z.strictObject({}));
		return Response.json(app().training.nextQuestion(event.locals.userId, event.params.id));
	});
