import { defineConfig } from 'drizzle-kit';

/**
 * Used only to generate SQL migrations from the schema (`npm run db:generate`).
 * Migrations are applied by the application (`npm run db:migrate` or at server start).
 */
export default defineConfig({
	dialect: 'sqlite',
	schema: './src/lib/server/db/schema.ts',
	out: './drizzle'
});
