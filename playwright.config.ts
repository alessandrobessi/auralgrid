import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);
/** A fresh, disposable database for every run; never the real DATABASE_PATH. */
const databasePath =
	process.env.E2E_DATABASE_PATH ?? join(tmpdir(), `auralgrid-e2e-${Date.now()}`, 'e2e.sqlite');

/**
 * Browser tests run against the production build and Node server (`scripts/start.js`), with a
 * temporary database.
 * Install browsers once with `npm run test:e2e:install` (or `npx playwright install <browser>`).
 * Run a single engine with `npm run test:e2e -- --project=chromium`.
 */
export default defineConfig({
	testDir: 'tests/e2e',
	testMatch: '**/*.e2e.ts',
	forbidOnly: isCI,
	retries: isCI ? 1 : 0,
	reporter: isCI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: 'http://127.0.0.1:4173',
		trace: 'retain-on-failure'
	},
	webServer: {
		command: 'npm run build && node scripts/start.js',
		env: { HOST: '127.0.0.1', PORT: '4173', DATABASE_PATH: databasePath },
		url: 'http://127.0.0.1:4173',
		reuseExistingServer: !isCI,
		timeout: 120_000
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] } },
		{ name: 'mobile-chromium', use: { ...devices['Pixel 7'] } }
	]
});
