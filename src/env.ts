/**
 * Environment variables (SvelteKit 3 `defineEnvVars`). Values are validated when the app starts
 * and are available from `$app/env/private` (server-only).
 */

import { defineEnvVars } from '@sveltejs/kit/env';
import { z } from 'zod';

export const variables = defineEnvVars({
	/** SQLite database file. Its directory is the application's persistent data directory. */
	DATABASE_PATH: {
		schema: z.string().min(1).default('./data/auralgrid.sqlite')
	},
	/** IANA timezone used when creating the local profile, if the server timezone is not wanted. */
	DEFAULT_TIMEZONE: {
		schema: z.string().min(1).optional()
	}
});
