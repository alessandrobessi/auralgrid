import { app } from '#lib/server/app.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	const { settings } = await parent();
	return { progress: app().progress.overview(locals.userId, settings.timezone) };
};
