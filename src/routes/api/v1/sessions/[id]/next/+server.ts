import { z } from 'zod';
import { app } from '#lib/server/app.js';
import { handleApi, readJson } from '#lib/server/http/responses.js';
import type { RequestHandler } from './$types';

/** The outstanding or next question, or an explicit completion state. Idempotent. */
export const POST: RequestHandler = ({ params, locals, request }) =>
	handleApi(async () => {
		await readJson(request, z.strictObject({}));
		return Response.json(app().training.nextQuestion(locals.userId, params.id));
	});
