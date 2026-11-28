import { app } from '#lib/server/app.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	const { settings } = await parent();
	const { training, assessments } = app();
	return {
		activeSessions: training
			.listActiveSessions(locals.userId)
			.filter((session) => session.mode === 'practice'),
		assessments: assessments.overview(locals.userId, settings.timezone)
	};
};
