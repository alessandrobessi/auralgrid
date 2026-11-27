import { answerSubmissionSchema } from '#lib/contracts/api.js';
import { app } from '#lib/server/app.js';
import { handleApi, readJson } from '#lib/server/http/responses.js';
import type { RequestHandler } from './$types';

/** Records the scored answer for a question. Idempotent for the same answer; 409 otherwise. */
export const POST: RequestHandler = ({ params, locals, request }) =>
	handleApi(async () => {
		const submission = await readJson(request, answerSubmissionSchema);
		return Response.json(app().training.submitAnswer(locals.userId, params.id, submission));
	});
