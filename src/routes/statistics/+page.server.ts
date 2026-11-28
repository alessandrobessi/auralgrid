import { app } from '#lib/server/app.js';
import { parseSkillSort, parseStatisticsFilters } from '#lib/server/services/statistics.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals, parent }) => {
	const { settings } = await parent();
	return {
		statistics: app().statistics.getStatistics(locals.userId, {
			timezone: settings.timezone,
			filters: parseStatisticsFilters(url.searchParams),
			sort: parseSkillSort(url.searchParams.get('sort'))
		}),
		matrixView:
			url.searchParams.get('matrix') === 'counts' ? ('counts' as const) : ('rows' as const)
	};
};
