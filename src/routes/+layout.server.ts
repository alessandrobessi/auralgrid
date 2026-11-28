import { app } from '#lib/server/app.js';
import type { LayoutServerLoad } from './$types';

/** User settings are needed by every page (theme, default volume, timezone, session length). */
export const load: LayoutServerLoad = ({ locals, depends }) => {
	depends('app:settings');
	return { settings: app().settings.getSettings(locals.userId) };
};
