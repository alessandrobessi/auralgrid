import { fail } from '@sveltejs/kit';
import { settingsFromForm } from '#lib/contracts/settings.js';
import { app } from '#lib/server/app.js';
import { ServiceError } from '#lib/server/services/errors.js';
import type { Actions } from './$types';

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const values = settingsFromForm(await request.formData());
		try {
			app().settings.updateSettings(locals.userId, values);
			return { saved: true };
		} catch (error) {
			if (error instanceof ServiceError && error.status === 400) {
				const fields = (error.details as { fields?: Record<string, string> } | undefined)?.fields;
				return fail(400, { fields: fields ?? {}, values });
			}
			throw error;
		}
	}
};
