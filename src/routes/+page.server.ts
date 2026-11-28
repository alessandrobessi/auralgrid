import { parseActivityPeriod } from '#lib/core/analytics/activity.js';
import { app } from '#lib/server/app.js';
import type { PageServerLoad } from './$types';

const RECENT_SESSIONS = 5;

export const load: PageServerLoad = async ({ url, locals, parent }) => {
	const { settings } = await parent();
	const { activity, history, training, assessments, recommendations } = app();
	return {
		activity: activity.getActivity(locals.userId, {
			timezone: settings.timezone,
			period: parseActivityPeriod(url.searchParams.get('period'))
		}),
		recent: history.listSessions(locals.userId, {
			timezone: settings.timezone,
			pageSize: RECENT_SESSIONS
		}).items,
		activeSessions: training.listActiveSessions(locals.userId, 3),
		assessments: assessments.overview(locals.userId, settings.timezone),
		recommendation: recommendations.daily(locals.userId)
	};
};
