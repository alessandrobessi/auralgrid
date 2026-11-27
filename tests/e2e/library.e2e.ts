import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Library preview with the real Tone.js engine. These tests verify that audio starts from a user
 * gesture, playback state transitions, cancellation, and the absence of side effects. They cannot
 * certify audible quality; that is a manual check (roadmap §13.3).
 */

function watch(page: Page) {
	const errors: string[] = [];
	const sideEffects: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(`console: ${message.text()}`);
	});
	page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
	page.on('request', (request) => {
		const url = new URL(request.url());
		// Tone.js loads its AudioWorklet module from an in-memory blob: URL; that is not a network request.
		const local = url.protocol === 'blob:' || url.hostname === '127.0.0.1';
		if (request.method() !== 'GET' || !local) {
			sideEffects.push(`${request.method()} ${request.url()}`);
		}
	});
	return { errors, sideEffects };
}

async function open(page: Page) {
	await page.goto('/library');
	await page.waitForLoadState('networkidle');
	return page.getByTestId('playback-status');
}

test('lists every catalog structure', async ({ page }) => {
	await open(page);
	await expect(page.getByTestId('interval')).toHaveCount(13);
	await expect(page.getByTestId('scale')).toHaveCount(13);
	await expect(page.getByTestId('chord')).toHaveCount(12);
	await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
});

test('plays a major scale, a minor third, and a minor seventh chord', async ({ page }) => {
	const { errors, sideEffects } = watch(page);
	const status = await open(page);
	await expect(status).toHaveText(/Ready/);

	const cases = [
		{ button: 'Play Major (Ionian) ascending', label: 'Major (Ionian) (ascending) from C4' },
		{ button: 'Play Minor third ascending', label: 'Minor third (ascending) from C4' },
		{ button: 'Play Minor seventh chord', label: 'Minor seventh chord from C4' }
	];
	for (const { button, label } of cases) {
		await page.getByRole('button', { name: button, exact: true }).click();
		await expect(status).toHaveText(`Playing: ${label}`);
		await expect(status).toHaveText(/Ready/, { timeout: 15_000 });
		await expect(page.getByRole('alert')).toHaveCount(0);
	}

	expect(errors).toEqual([]);
	expect(sideEffects).toEqual([]);
});

test('a new playback replaces the current one, and Stop cancels playback', async ({ page }) => {
	const { errors } = watch(page);
	const status = await open(page);

	await page.getByRole('button', { name: 'Play Dorian up and down', exact: true }).click();
	await expect(status).toHaveText(/Playing: Dorian/);
	await page.getByRole('button', { name: 'Play Major chord', exact: true }).click();
	await expect(status).toHaveText('Playing: Major chord from C4');
	await expect(status).toHaveText(/Ready/, { timeout: 10_000 });

	await page.getByRole('button', { name: 'Play Locrian ascending', exact: true }).click();
	await expect(status).toHaveText(/Playing: Locrian/);
	await page.getByRole('button', { name: 'Stop' }).click();
	await expect(status).toHaveText(/Ready/);
	await expect(page.getByRole('button', { name: 'Stop' })).toBeDisabled();

	await expect(page.getByRole('alert')).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('the selected root note is used for playback', async ({ page }) => {
	const status = await open(page);
	await page.getByLabel('Root note').selectOption({ label: 'G3' });
	await page.getByRole('button', { name: 'Play Perfect fifth harmonic', exact: true }).click();
	await expect(status).toHaveText('Playing: Perfect fifth (harmonic) from G3');
	await page.getByRole('button', { name: 'Stop' }).click();
	await expect(status).toHaveText(/Ready/);
});

test('the server build never loads Tone.js', ({ browserName }, testInfo) => {
	test.skip(testInfo.project.name !== 'chromium', 'Static build check; run once');
	void browserName;
	const serverDir = join(import.meta.dirname, '..', '..', 'build', 'server');
	const jsFiles = readdirSync(serverDir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
		.map((entry) => join(entry.parentPath, entry.name));
	expect(jsFiles.length).toBeGreaterThan(0);

	// Vite may emit the client-only chunk as an orphan file, but no server module may load it
	// or import Tone.js.
	const loaders = jsFiles.filter((file) => {
		if (file.endsWith(join('chunks', 'tone-backend.js'))) return false;
		const source = readFileSync(file, 'utf8');
		return (
			/tone-backend/.test(source) || /from\s*["']tone["']|import\(\s*["']tone["']\s*\)/.test(source)
		);
	});
	expect(loaders).toEqual([]);
});
