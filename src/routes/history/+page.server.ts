import { app } from '#lib/server/app.js';
import { parseHistoryFilters, parsePage } from '#lib/server/services/history.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals, parent }) => {
	const { settings } = await parent();
	return {
		history: app().history.listSessions(locals.userId, {
			filters: parseHistoryFilters(url.searchParams),
			page: parsePage(url.searchParams),
			timezone: settings.timezone
		})
	};
};
