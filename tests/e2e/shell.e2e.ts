import { expect, test, type Page } from '@playwright/test';

const routes = [
	{ path: '/', heading: 'Overview', nav: 'Overview', notice: false },
	{ path: '/train', heading: 'Train', nav: 'Train', notice: false },
	{ path: '/statistics', heading: 'Statistics', nav: 'Statistics', notice: true },
	{ path: '/history', heading: 'History', nav: 'History', notice: false },
	{ path: '/library', heading: 'Library', nav: 'Library', notice: true },
	{ path: '/settings', heading: 'Settings', nav: 'Settings', notice: true }
] as const;

/** Collects console errors and uncaught page errors for the lifetime of the page. */
function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on('console', (message) => {
		if (message.type() === 'error') errors.push(`console: ${message.text()}`);
	});
	page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
	return errors;
}

/** Waits until client-side code has loaded and run, so hydration errors would have surfaced. */
async function waitForHydration(page: Page) {
	await page.waitForLoadState('networkidle');
}

for (const route of routes) {
	test(`${route.path} renders without errors`, async ({ page }) => {
		const errors = trackErrors(page);
		const response = await page.goto(route.path);

		expect(response?.status()).toBe(200);
		await waitForHydration(page);
		await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible();
		await expect(page).toHaveTitle(`${route.heading} · AuralGrid`);
		await expect(page.getByTestId('status-notice')).toHaveCount(route.notice ? 1 : 0);
		await expect(
			page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: route.nav })
		).toHaveAttribute('aria-current', 'page');
		expect(errors).toEqual([]);
	});
}

test('server-rendered HTML contains the page content before hydration', async ({ request }) => {
	const response = await request.get('/statistics');
	expect(response.status()).toBe(200);
	const html = await response.text();
	expect(html).toContain('Statistics are not available yet');
	expect(html).toContain('aria-current="page"');
});

test('primary navigation moves between all sections', async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto('/');
	await waitForHydration(page);
	const nav = page.getByRole('navigation', { name: 'Primary' });

	for (const route of routes) {
		await nav.getByRole('link', { name: route.nav }).click();
		await expect(page).toHaveURL(route.path);
		await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible();
		await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
	}
	expect(errors).toEqual([]);
});

test('keyboard users can skip to content and navigate with the keyboard', async ({
	page,
	browserName
}) => {
	// WebKit on macOS only moves focus to links with Option+Tab unless "Press Tab to highlight
	// each item" is enabled, so WebKit is exercised with the platform's link-navigation key.
	const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';

	await page.goto('/');
	await waitForHydration(page);

	await page.keyboard.press(tab);
	const skipLink = page.getByRole('link', { name: 'Skip to content' });
	await expect(skipLink).toBeFocused();
	await expect(skipLink).toBeVisible();

	await page.keyboard.press('Enter');
	await expect(page.locator('#main-content')).toBeFocused();

	// From the top of the page: skip link, brand link, then the primary navigation in order.
	await page.goto('/');
	await waitForHydration(page);
	await page.keyboard.press(tab);
	await page.keyboard.press(tab);
	const brand = page.getByRole('link', { name: 'AuralGrid' });
	await expect(brand).toBeFocused();
	// Keyboard focus shows the themed focus ring.
	expect(await brand.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
	await page.keyboard.press(tab);
	const nav = page.getByRole('navigation', { name: 'Primary' });
	await expect(nav.getByRole('link', { name: 'Overview' })).toBeFocused();
	await page.keyboard.press(tab);
	await expect(nav.getByRole('link', { name: 'Train' })).toBeFocused();

	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('/train');
	await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
});

test('pages do not overflow horizontally on a small mobile viewport', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	for (const route of routes) {
		await page.goto(route.path);
		await waitForHydration(page);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, `horizontal overflow on ${route.path}`).toBeLessThanOrEqual(0);
	}
});

test('unknown routes show a not-found page with a way back', async ({ page }) => {
	const response = await page.goto('/does-not-exist');
	expect(response?.status()).toBe(404);
	await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
	await page.getByRole('link', { name: 'Back to Overview' }).click();
	await expect(page).toHaveURL('/');
});
