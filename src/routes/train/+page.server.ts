import { app } from '#lib/server/app.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	const { settings } = await parent();
	const { training, assessments, recommendations } = app();
	return {
		activeSessions: training
			.listActiveSessions(locals.userId)
			.filter((session) => session.mode !== 'assessment'),
		assessments: assessments.overview(locals.userId, settings.timezone),
		recommendation: recommendations.daily(locals.userId)
	};
};
