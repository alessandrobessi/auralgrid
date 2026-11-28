/** Shared browser-test helpers. Each test creates its own sessions in the shared e2e database. */

import { expect, type Page } from '@playwright/test';

/** Uses the silent audio engine, which finishes each playback after 150 ms without sound. */
export async function useSilentAudio(page: Page) {
	await page.addInitScript(() => localStorage.setItem('auralgrid:audio', 'silent'));
}

export function trackErrors(page: Page) {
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

export async function startSession(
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

export const answers = (page: Page) =>
	page.getByRole('list', { name: 'Answers' }).getByRole('button');

export async function answerCurrent(page: Page, optionIndex = 0) {
	await page.getByRole('button', { name: /Play/ }).click();
	await expect(answers(page).first()).toBeEnabled();
	await answers(page).nth(optionIndex).click();
	await expect(page.getByTestId('feedback')).toHaveText(/Correct|Incorrect/);
}
