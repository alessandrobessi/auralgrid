import { expect, test, type Page } from '@playwright/test';

/**
 * Interval training workflows (AG-014, AG-015) with the silent audio engine, which finishes each
 * playback after 150 ms without sound. Each test creates its own session in the e2e database.
 */

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('auralgrid:audio', 'silent'));
});

function trackErrors(page: Page) {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => {
		// Failed requests deliberately aborted by a test are expected console noise.
		if (message.type() === 'error' && !message.text().includes('Failed to load resource')) {
			errors.push(message.text());
		}
	});
	return errors;
}

async function startSession(
	page: Page,
	preset = 'basic-intervals',
	questions = '10',
	exercise = 'interval-recognition'
) {
	await page.goto(`/train/${exercise}?preset=${preset}`);
	await page.waitForLoadState('networkidle');
	await page.getByLabel('Questions').selectOption(questions);
	await page.getByRole('button', { name: 'Start session' }).click();
	await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]{36}$/);
	await expect(page.getByTestId('progress')).toHaveText(/Question 1/);
}

const answers = (page: Page) => page.getByRole('list', { name: 'Answers' }).getByRole('button');

async function answerCurrent(page: Page, optionIndex = 0) {
	await page.getByRole('button', { name: /Play/ }).click();
	await expect(answers(page).first()).toBeEnabled();
	await answers(page).nth(optionIndex).click();
	await expect(page.getByTestId('feedback')).toHaveText(/Correct|Incorrect/);
}

test('completes a 10-question interval session and shows the summary', async ({ page }) => {
	const errors = trackErrors(page);
	await startSession(page);
	await expect(answers(page)).toHaveCount(5);
	await expect(answers(page).first()).toBeDisabled();

	for (let i = 1; i <= 10; i++) {
		await expect(page.getByTestId('progress')).toHaveText(`Question ${i} / 10`);
		await answerCurrent(page, i % 5);
		await page.getByRole('button', { name: i === 10 ? 'See results' : 'Next question' }).click();
	}

	await expect(page.getByRole('heading', { name: 'Session summary' })).toBeVisible();
	await expect(page.getByTestId('session-status')).toHaveText('Completed');
	await expect(page.getByTestId('summary-score')).toHaveText(/\d+ \/ 10/);
	await expect(page.getByRole('row')).toHaveCount(6);
	expect(errors).toEqual([]);
});

for (const [exercise, preset, category, options] of [
	['scale-recognition', 'modes', 'scale', 7],
	['chord-recognition', 'triads', 'chord', 4]
] as const) {
	test(`completes a ${category} session with the same workflow`, async ({ page }) => {
		const errors = trackErrors(page);
		await startSession(page, preset, '10', exercise);
		await expect(page.getByText(`Which ${category} do you hear?`)).toBeVisible();
		await expect(answers(page)).toHaveCount(options);
		for (let i = 1; i <= 10; i++) {
			await answerCurrent(page, i % options);
			await page.getByRole('button', { name: i === 10 ? 'See results' : 'Next question' }).click();
		}
		await expect(page.getByTestId('session-status')).toHaveText('Completed');
		await expect(page.getByRole('heading', { name: `By ${category}` })).toBeVisible();
		expect(errors).toEqual([]);
	});
}

test('works with the keyboard: Space plays, digits answer, Enter continues', async ({ page }) => {
	await startSession(page);
	await page.locator('body').click({ position: { x: 1, y: 1 } });
	await page.keyboard.press('Space');
	await expect(answers(page).first()).toBeEnabled();
	await page.keyboard.press('Space');
	await expect(page.getByTestId('replay-count')).toHaveText('1');
	await expect(answers(page).first()).toBeEnabled();
	await page.keyboard.press('3');
	await expect(page.getByTestId('feedback')).toHaveText(/Correct|Incorrect/);
	await expect(answers(page).nth(2)).toContainText(/Correct answer|Your answer/);
	await page.locator('body').click({ position: { x: 1, y: 1 } });
	await page.keyboard.press('Enter');
	await expect(page.getByTestId('progress')).toHaveText('Question 2 / 10');
});

test('restores progress after a reload without creating duplicate answers', async ({ page }) => {
	await startSession(page);
	await answerCurrent(page, 1);
	const feedback = await page.getByTestId('feedback').innerText();

	// Reload after answering: the saved result is shown again.
	await page.reload();
	await expect(page.getByTestId('progress')).toHaveText('Question 1 / 10');
	await expect(page.getByTestId('feedback')).toHaveText(feedback);
	await expect(page.getByTestId('score')).toHaveText(/Correct: \d · Incorrect: \d/);

	// Reload with an unanswered question: the same question must be played again.
	await page.getByRole('button', { name: 'Next question' }).click();
	await expect(page.getByTestId('progress')).toHaveText('Question 2 / 10');
	await page.reload();
	await expect(page.getByTestId('progress')).toHaveText('Question 2 / 10');
	await expect(answers(page).first()).toBeDisabled();
	await answerCurrent(page, 0);

	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByTestId('summary-score')).toHaveText(/\d \/ 2/);
});

test('keeps the selection after a failed save and records exactly one answer on retry', async ({
	page
}) => {
	trackErrors(page);
	await startSession(page);
	await page.getByRole('button', { name: /Play/ }).click();
	await expect(answers(page).first()).toBeEnabled();

	await page.route('**/api/v1/sessions/*/answers', (route) => route.abort());
	await answers(page).nth(2).click();
	await expect(page.getByRole('alert')).toHaveText(/not saved/);
	await expect(page.getByTestId('feedback')).not.toHaveText(/Correct|Incorrect/);
	await expect(answers(page).first()).toBeEnabled();

	await page.unroute('**/api/v1/sessions/*/answers');
	await answers(page).nth(2).click();
	await expect(page.getByTestId('feedback')).toHaveText(/Correct|Incorrect/);
	// A double click on an answer cannot submit twice: the options are disabled after saving.
	await expect(answers(page).nth(2)).toBeDisabled();

	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByTestId('summary-score')).toHaveText(/\d \/ 1/);
});

test('finishing early produces an incomplete session with partial results', async ({ page }) => {
	await startSession(page);
	await answerCurrent(page, 0);
	await page.getByRole('button', { name: 'Next question' }).click();
	await answerCurrent(page, 1);
	await page.getByRole('button', { name: 'Finish' }).click();

	await expect(page.getByTestId('session-status')).toHaveText('Incomplete');
	await expect(page.getByTestId('summary-score')).toHaveText(/\d \/ 2/);

	// The ended session cannot be resumed; reloading shows the summary again.
	await page.reload();
	await expect(page.getByRole('heading', { name: 'Session summary' })).toBeVisible();
});

test('finishing without answers is labelled abandoned with no accuracy', async ({ page }) => {
	await startSession(page);
	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByTestId('session-status')).toHaveText('Abandoned');
	await expect(page.getByTestId('summary-accuracy')).toHaveText('—');
});

test('an active session can be resumed from the Train page', async ({ page }) => {
	await startSession(page);
	const url = page.url();
	await page.goto('/train');
	// Other tests run in parallel against the same database: pick this session's link.
	const resume = page.locator(`a[href="${new URL(url).pathname}"]`);
	await expect(resume).toHaveText('Resume');
	await resume.click();
	await expect(page).toHaveURL(url);
});

test('invalid configurations cannot be started', async ({ page }) => {
	await page.goto('/train/interval-recognition');
	await page.waitForLoadState('networkidle');
	for (const label of ['Major third', 'Perfect fourth', 'Perfect fifth', 'Perfect octave']) {
		await page.getByLabel(label, { exact: true }).uncheck();
	}
	await expect(page.getByRole('alert')).toHaveText(/at least 2/);
	await expect(page.getByRole('button', { name: 'Start session' })).toBeDisabled();

	await page.getByLabel('Major third', { exact: true }).check();
	await expect(page.getByRole('button', { name: 'Start session' })).toBeEnabled();
});

test('unknown exercises and sessions return 404', async ({ page }) => {
	expect((await page.goto('/train/not-an-exercise'))?.status()).toBe(404);
	expect((await page.goto('/sessions/00000000-0000-4000-8000-000000000000'))?.status()).toBe(404);
});
