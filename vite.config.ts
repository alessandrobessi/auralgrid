import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			// The same-origin check in hooks.server.ts covers form actions and API requests without
			// comparing the scheme (adapter-node assumes https unless ORIGIN is set). ADR 0009.
			csrf: { trustedOrigins: ['*'] }
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					// Pure modules (music theory, exercises, analytics, utilities). No DOM, no database.
					name: 'unit',
					environment: 'node',
					include: ['tests/unit/**/*.{test,spec}.ts']
				}
			},
			{
				extends: './vite.config.ts',
				test: {
					// Server services and database against disposable SQLite files (never DATABASE_PATH).
					name: 'integration',
					environment: 'node',
					include: ['tests/integration/**/*.{test,spec}.ts']
				}
			},
			// Opt-in performance benchmark (AG-048): `npm run bench`. Never part of `npm test`.
			...(process.env.BENCH === '1'
				? [
						{
							extends: './vite.config.ts',
							test: {
								name: 'perf',
								environment: 'node',
								include: ['tests/perf/**/*.perf.ts'],
								testTimeout: 600_000
							}
						}
					]
				: [])
		]
	}
});
