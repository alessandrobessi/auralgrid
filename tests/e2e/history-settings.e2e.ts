import { expect, test } from '@playwright/test';
import { answerCurrent, startSession, trackErrors, useSilentAudio } from './helpers.js';

/** History and session detail (AG-022) and settings persistence (AG-023). */

test.beforeEach(async ({ page }) => {
	await useSilentAudio(page);
});

test('history lists a finished session that opens with replayable details', async ({ page }) => {
	const errors = trackErrors(page);
	await startSession(page, 'modes', '10', 'scale-recognition');
	const id = new URL(page.url()).pathname.split('/').at(-1)!;
	await answerCurrent(page, 0);
	await page.getByRole('button', { name: 'Next question' }).click();
	await answerCurrent(page, 1);
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByTestId('session-status')).toHaveText('Incomplete');

	// Filters narrow the list; other tests add sessions in parallel, so find this one by ID.
	await page.goto('/history?category=scale&status=incomplete');
	const row = page.locator(`[data-session-id="${id}"]:visible`);
	await expect(row).toContainText('Scale recognition');
	await expect(row).toContainText('Modes');
	await expect(row).toContainText('Incomplete');
	await expect(row).toContainText(/2 \/ 10/);
	await page.goto('/history?category=chord');
	await expect(page.locator(`[data-session-id="${id}"]:visible`)).toHaveCount(0);

	await page.goto('/history?category=scale&status=incomplete');
	await row.getByRole('link').first().click();
	await expect(page).toHaveURL(new RegExp(`/sessions/${id}$`));
	await expect(page.getByTestId('attempts-table').getByRole('row')).toHaveCount(3);
	await expect(page.getByText('Preset', { exact: true })).toBeVisible();

	// Replaying a historical question uses only stored audio: no API request, no attempt.
	const apiCalls: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('/api/')) apiCalls.push(request.url());
	});
	await page.getByRole('button', { name: 'Listen to question 1' }).click();
	await expect(page.getByRole('button', { name: 'Listen to question 1' })).toHaveText(/Listen/);
	await page.getByRole('button', { name: 'Listen to question 2' }).click();
	await page.waitForTimeout(400);
	expect(apiCalls).toEqual([]);
	await page.reload();
	await expect(page.getByTestId('summary-score')).toHaveText(/\d \/ 2/);
	expect(errors).toEqual([]);
});

test('history shows every status, including sessions in progress with Resume', async ({ page }) => {
	await startSession(page, 'triads', '10', 'chord-recognition');
	const path = new URL(page.url()).pathname;
	await page.goto('/history?status=active&category=chord');
	const row = page.locator(`[data-session-id="${path.split('/').at(-1)}"]:visible`);
	await expect(row).toContainText('In progress');
	await row.getByRole('link', { name: 'Resume' }).click();
	await expect(page).toHaveURL(path);
	await expect(page.getByTestId('progress')).toHaveText('Question 1 / 10');
});

test('history pages and invalid filters are handled', async ({ page }) => {
	await page.goto('/history?status=nonsense&from=2026-13-40&page=-3');
	await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
	await expect(page.getByTestId('history-total')).toHaveText(/^\d+ sessions?$/);
	await page.goto('/history?from=1990-01-01&to=1990-01-02');
	await expect(page.getByText('No sessions match these filters.')).toBeVisible();
});

test('library playback never contacts the training API', async ({ page }) => {
	const apiCalls: string[] = [];
	page.on('request', (request) => {
		if (request.url().includes('/api/')) apiCalls.push(request.url());
	});
	await page.goto('/library');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: /Play/ }).first().click();
	await page.waitForTimeout(400);
	expect(apiCalls).toEqual([]);
});

test.describe('settings', () => {
	// Settings are global to the instance, so one browser project changes them, serially.
	test.describe.configure({ mode: 'serial' });
	test.skip(
		({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
		'Settings are global to the instance: only the desktop Chromium project changes them'
	);

	test('are saved, survive a reload, and apply to new sessions only', async ({ page }) => {
		await startSession(page, 'basic-intervals', '20');
		const earlier = page.url();

		await page.goto('/settings');
		await page.waitForLoadState('networkidle');
		await page.getByLabel('Dark').check();
		await page.getByLabel('Timezone').fill('America/New_York');
		await page.getByLabel('Default session length').selectOption('10');
		await page.getByRole('button', { name: 'Save settings' }).click();
		await expect(page.getByRole('status').getByText('Settings saved.')).toBeVisible();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
		await expect(page.getByLabel('Dark')).toBeChecked();
		await expect(page.getByLabel('Timezone')).toHaveValue('America/New_York');
		await expect(page.getByLabel('Default session length')).toHaveValue('10');

		// New sessions start with the preferred length; the earlier session keeps 20 questions.
		await page.goto('/train/interval-recognition?preset=basic-intervals');
		await expect(page.getByLabel('Questions')).toHaveValue('10');
		await page.goto(earlier);
		await expect(page.getByTestId('progress')).toHaveText('Question 1 / 20');
		await page.goto('/history');
		await expect(page.getByText('Dates are local to America/New_York')).toBeVisible();
	});

	test('reject an invalid timezone and keep the previous value', async ({ page }) => {
		await page.goto('/settings');
		await page.waitForLoadState('networkidle');
		await page.getByLabel('Timezone').fill('Mars/Olympus');
		await page.getByRole('button', { name: 'Save settings' }).click();
		await expect(page.getByText('Unknown timezone')).toBeVisible();
		await page.reload();
		await expect(page.getByLabel('Timezone')).toHaveValue('America/New_York');
	});

	test.afterAll(async ({ browser, browserName, isMobile }) => {
		if (browserName !== 'chromium' || isMobile) return;
		// Restore the defaults for anyone using this e2e database afterwards.
		const page = await browser.newPage({ baseURL: 'http://127.0.0.1:4173' });
		await page.goto('/settings');
		await page.waitForLoadState('networkidle');
		await page.getByLabel('Follow system').check();
		await page.getByLabel('Timezone').fill('UTC');
		await page.getByLabel('Default session length').selectOption('20');
		await page.getByRole('button', { name: 'Save settings' }).click();
		await expect(page.getByRole('status').getByText('Settings saved.')).toBeVisible();
		await page.close();
	});
});
