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
		{ button: 'Play Minor seventh chord together', label: 'Minor seventh chord from C4' }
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
	await page.getByRole('button', { name: 'Play Major chord together', exact: true }).click();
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

test('the audio check measures the real synth chain without clipping, clicks, or overlap (AG-045)', async ({
	page
}) => {
	test.setTimeout(90_000);
	const { errors, sideEffects } = watch(page);
	await page.goto('/library/audio-check');
	await page.waitForLoadState('networkidle');
	await page.getByTestId('run-audio-check').click();
	const summary = page.getByTestId('audio-check-summary');
	await expect(summary).toBeVisible({ timeout: 60_000 });
	const failed = await page
		.locator('[data-case][data-pass="false"]')
		.evaluateAll((items) => items.map((item) => item.textContent?.replace(/\s+/g, ' ')));
	expect(failed).toEqual([]);
	await expect(summary).toHaveText('12 of 12 checks passed');
	expect(errors).toEqual([]);
	expect(sideEffects).toEqual([]);
});

test('every structure has an explanation, notes from the root, and playback; filters and search work (AG-049)', async ({
	page
}) => {
	const { errors, sideEffects } = watch(page);
	await open(page);
	for (const [testId, count] of [
		['interval', 13],
		['scale', 13],
		['chord', 12]
	] as const) {
		const items = page.getByTestId(testId);
		await expect(items).toHaveCount(count);
		for (const item of await items.all()) {
			await expect(item.locator('p').nth(1)).not.toBeEmpty();
			await expect(item.getByRole('button')).toHaveCount(3);
		}
	}
	await expect(page.getByTestId('chord').first()).toContainText('On C4: C4 E4 G4');

	await page.getByRole('button', { name: 'Chords', exact: true }).click();
	await expect(page.getByTestId('interval')).toHaveCount(0);
	await expect(page.getByTestId('chord')).toHaveCount(12);
	await page.getByLabel('Search').fill('dominant');
	await expect(page.getByTestId('chord')).toHaveCount(1);
	await expect(page.getByTestId('library-count')).toHaveText('1 shown');
	await page.getByLabel('Search').fill('zzz');
	await expect(page.getByTestId('library-count')).toHaveText('Nothing matches this search.');
	await page.getByLabel('Search').fill('');
	await page.getByRole('button', { name: 'All', exact: true }).click();
	await expect(page.getByTestId('scale')).toHaveCount(13);

	await page.getByLabel('Tempo').selectOption('160');
	await page
		.getByRole('button', { name: 'Play Dominant seventh arpeggio up', exact: true })
		.click();
	await expect(page.getByTestId('playback-status')).toContainText('Dominant seventh (arpeggio up)');
	await page.getByRole('button', { name: 'Stop' }).click();
	await expect(page.getByTestId('playback-status')).toHaveText(/Ready · 160 BPM/);
	expect(errors).toEqual([]);
	expect(sideEffects).toEqual([]);
});

test('lists every progression with its chords in the chosen key and plays it (ADR 0017)', async ({
	page
}) => {
	const { errors, sideEffects } = watch(page);
	const status = await open(page);
	await page.getByRole('button', { name: 'Progressions', exact: true }).click();
	await expect(page.getByTestId('progression')).toHaveCount(10);
	await expect(page.getByTestId('chord')).toHaveCount(0);
	const pop = page.getByTestId('progression').filter({ hasText: 'I–V–vi–IV' }).first();
	await expect(pop).toContainText('In C major: C – G – Am – F');
	await page.getByLabel('Root note').selectOption({ label: 'A3' });
	await expect(page.getByTestId('progression').filter({ hasText: 'i–VII–VI–V' })).toContainText(
		'In A minor: Am – G – F – E'
	);
	await page.getByLabel('Search').fill('andalusian');
	await expect(page.getByTestId('progression')).toHaveCount(1);
	await page.getByRole('button', { name: 'Play i–VII–VI–V progression' }).click();
	await expect(status).toHaveText('Playing: i–VII–VI–V progression from A3');
	await page.getByRole('button', { name: 'Stop' }).click();
	expect(errors).toEqual([]);
	expect(sideEffects).toEqual([]);
});
