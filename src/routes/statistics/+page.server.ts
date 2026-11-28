import { app } from '#lib/server/app.js';
import { parseSkillSort, parseStatisticsFilters } from '#lib/server/services/statistics.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals, parent }) => {
	const { settings } = await parent();
	const { statistics, assessments, recommendations } = app();
	const filters = parseStatisticsFilters(url.searchParams);
	return {
		assessments: assessments.overview(locals.userId, settings.timezone),
		statistics: statistics.getStatistics(locals.userId, {
			timezone: settings.timezone,
			filters,
			sort: parseSkillSort(url.searchParams.get('sort'))
		}),
		skillEstimates: filters.category
			? recommendations.estimates(locals.userId, { category: filters.category }).slice(0, 4)
			: null,
		matrixView:
			url.searchParams.get('matrix') === 'counts' ? ('counts' as const) : ('rows' as const)
	};
};
