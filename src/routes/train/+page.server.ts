import { app } from '#lib/server/app.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => ({
	activeSessions: app().training.listActiveSessions(locals.userId)
});
