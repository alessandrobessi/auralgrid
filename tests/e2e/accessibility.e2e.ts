/**
 * Automated accessibility checks (AG-047): axe-core (WCAG 2.1 A and AA rules) on every page, in
 * light and dark themes, on desktop and phone layouts. Automated checks find a subset of issues;
 * the manual review is recorded in docs/PROGRESS.md.
 */

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { answerCurrent, startSession, useSilentAudio } from './helpers.js';

test.skip(
	({ browserName }) => browserName !== 'chromium',
	'axe results do not depend on the engine; desktop and phone Chromium cover both layouts'
);

const pages = [
	'/',
	'/train',
	'/train/chord-recognition?preset=triads',
	'/statistics?range=365d&category=interval',
	'/history',
	'/library',
	'/library/audio-check',
	'/settings',
	'/progress'
];

async function audit(page: Page) {
	const results = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return results.violations.map((violation) => ({
		id: violation.id,
		impact: violation.impact,
		help: violation.help,
		targets: violation.nodes.slice(0, 5).map((node) => node.target.join(' '))
	}));
}

for (const scheme of ['light', 'dark'] as const) {
	test.describe(`${scheme} theme`, () => {
		test.use({ colorScheme: scheme });

		for (const path of pages) {
			test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
				await page.goto(path);
				await page.waitForLoadState('networkidle');
				expect(await audit(page)).toEqual([]);
			});
		}

		test('a training question, its feedback, and the summary have no violations', async ({
			page
		}) => {
			await useSilentAudio(page);
			await startSession(page);
			expect(await audit(page)).toEqual([]);
			await answerCurrent(page, 0);
			expect(await audit(page)).toEqual([]);
			await page.getByRole('button', { name: 'Finish' }).click();
			await expect(page.getByTestId('session-status')).toBeVisible();
			expect(await audit(page)).toEqual([]);
		});
	});
}

test('reduced motion turns off transitions and animations', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/train');
	const durations = await page.evaluate(() => {
		const button = document.querySelector('.btn')!;
		const card = document.querySelector('.card-interactive')!;
		return [getComputedStyle(button).transitionDuration, getComputedStyle(card).transitionDuration];
	});
	for (const duration of durations) {
		for (const part of duration.split(',')) expect(parseFloat(part)).toBeLessThanOrEqual(0.0001);
	}
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	const normal = await page.evaluate(
		() => getComputedStyle(document.querySelector('.btn')!).transitionDuration
	);
	expect(parseFloat(normal)).toBeGreaterThan(0.05);
});
