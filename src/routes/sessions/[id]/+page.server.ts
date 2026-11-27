import { error } from '@sveltejs/kit';
import { app } from '#lib/server/app.js';
import { ServiceError } from '#lib/server/services/errors.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params, locals }) => {
	const { training } = app();
	try {
		const state = training.getSessionState(locals.userId, params.id);
		const summary =
			state.session.status === 'active'
				? null
				: training.getSessionSummary(locals.userId, params.id);
		return { state, summary };
	} catch (cause) {
		if (cause instanceof ServiceError && cause.status === 404) error(404, 'Session not found');
		throw cause;
	}
};
