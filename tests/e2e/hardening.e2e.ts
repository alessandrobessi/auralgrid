import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { answerCurrent, answers, startSession, trackErrors, useSilentAudio } from './helpers.js';

/**
 * Lifecycle hardening (AG-020), timing (AG-021), and recoverable errors (AG-024) through the real
 * server and browser.
 */

test.beforeEach(async ({ page }) => {
	await useSilentAudio(page);
});

const sessionIdOf = (page: Page) => new URL(page.url()).pathname.split('/').at(-1)!;

async function sessionState(request: APIRequestContext, id: string) {
	const response = await request.get(`/api/v1/sessions/${id}`);
	expect(response.ok()).toBe(true);
	return (await response.json()) as {
		session: { answeredCount: number; status: string; activeDurationMs: number | null };
		current: { question: { id: string; options: { id: string }[] } } | null;
	};
}

test('concurrent API requests issue one question and record one answer', async ({ request }) => {
	const created = await request.post('/api/v1/sessions', {
		data: {
			requestId: crypto.randomUUID(),
			config: {
				exerciseId: 'interval-recognition',
				category: 'interval',
				playback: 'ascending',
				answerPool: ['m3', 'M3'],
				rootMinMidi: 48,
				rootMaxMidi: 71,
				rootMode: 'random',
				instrument: 'synth',
				tempoBpm: 100,
				questionCount: 10,
				mode: 'practice'
			}
		}
	});
	expect(created.status()).toBe(201);
	const { id } = (await created.json()) as { id: string };

	const nexts = await Promise.all(
		Array.from({ length: 12 }, () => request.post(`/api/v1/sessions/${id}/next`, { data: {} }))
	);
	const questionIds = new Set(
		await Promise.all(
			nexts.map(async (r) => ((await r.json()) as { question: { id: string } }).question.id)
		)
	);
	expect(questionIds.size).toBe(1);
	const [questionId] = questionIds;

	const submit = (selectedAnswer: string) =>
		request.post(`/api/v1/sessions/${id}/answers`, {
			data: { questionId, selectedAnswer, responseTimeMs: 1000, replayCount: 0 }
		});
	const results = await Promise.all([
		...Array.from({ length: 6 }, () => submit('m3')),
		...Array.from({ length: 6 }, () => submit('M3'))
	]);
	const statuses = results.map((r) => r.status()).sort();
	// Whichever answer committed first wins; the other answer is a conflict.
	expect(statuses.filter((s) => s === 200)).toHaveLength(6);
	expect(statuses.filter((s) => s === 409)).toHaveLength(6);
	const attemptIds = new Set(
		await Promise.all(
			results
				.filter((r) => r.status() === 200)
				.map(async (r) => ((await r.json()) as { result: { attemptId: string } }).result.attemptId)
		)
	);
	expect(attemptIds.size).toBe(1);
	expect((await sessionState(request, id)).session.answeredCount).toBe(1);
});

test('a second tab that answers differently is shown the saved answer', async ({
	page,
	context,
	request
}) => {
	await startSession(page);
	const other = await context.newPage();
	await other.goto(page.url());
	await expect(other.getByTestId('progress')).toHaveText('Question 1 / 10');

	await answerCurrent(page, 0);
	const saved = await page.getByTestId('feedback').innerText();

	await other.getByRole('button', { name: /Play/ }).click();
	await expect(answers(other).first()).toBeEnabled();
	await answers(other).nth(1).click();
	await expect(other.getByRole('alert')).toHaveText(/already answered/);
	await expect(other.getByTestId('feedback')).toContainText(saved.split('\n')[0]);
	await expect(answers(other).first()).toContainText(/Your answer|Correct answer/);
	expect((await sessionState(request, sessionIdOf(page))).session.answeredCount).toBe(1);
});

test('Next in a tab whose session was finished elsewhere shows the summary', async ({
	page,
	context
}) => {
	await startSession(page);
	const other = await context.newPage();
	await other.goto(page.url());
	await answerCurrent(page, 0);
	await other.getByRole('button', { name: 'Finish' }).click();
	await expect(other.getByTestId('session-status')).toHaveText('Incomplete');

	await page.getByRole('button', { name: 'Next question' }).click();
	await expect(page.getByTestId('session-status')).toHaveText('Incomplete');
	await expect(page.getByTestId('summary-score')).toHaveText(/\d \/ 1/);
});

test('an answer saved on the server whose response was lost is not duplicated on retry', async ({
	page,
	request
}) => {
	trackErrors(page);
	await startSession(page);
	await page.getByRole('button', { name: /Play/ }).click();
	await expect(answers(page).first()).toBeEnabled();

	// The request reaches the server and commits, but the browser never sees the response.
	await page.route('**/api/v1/sessions/*/answers', async (route) => {
		await route.fetch();
		await route.abort('connectionreset');
	});
	await answers(page).nth(1).click();
	await expect(page.getByRole('alert')).toHaveText(/not saved/);
	expect((await sessionState(request, sessionIdOf(page))).session.answeredCount).toBe(1);

	await page.unroute('**/api/v1/sessions/*/answers');
	await answers(page).nth(1).click();
	await expect(page.getByTestId('feedback')).toHaveText(/Correct|Incorrect/);
	await expect(page.getByTestId('score')).toHaveText(/Correct: \d · Incorrect: \d/);
	expect((await sessionState(request, sessionIdOf(page))).session.answeredCount).toBe(1);
});

test('a server error is reported with a reference and can be retried', async ({ page }) => {
	trackErrors(page);
	await startSession(page);
	await answerCurrent(page, 0);

	await page.route('**/api/v1/sessions/*/next', (route) =>
		route.fulfill({
			status: 500,
			contentType: 'application/json',
			body: JSON.stringify({
				error: { code: 'internal', message: 'An unexpected error occurred', reference: 'abc12345' }
			})
		})
	);
	await page.getByRole('button', { name: 'Next question' }).click();
	await expect(page.getByRole('alert')).toHaveText(/could not be loaded.*Reference abc12345/);
	// The confirmed answer is still displayed, and Next can be retried.
	await expect(page.getByTestId('feedback')).toHaveText(/Correct|Incorrect/);

	await page.unroute('**/api/v1/sessions/*/next');
	await page.getByRole('button', { name: 'Next question' }).click();
	await expect(page.getByTestId('progress')).toHaveText('Question 2 / 10');
});

test('API error responses never expose internals', async ({ request }) => {
	const malformed = await request.post('/api/v1/sessions', {
		headers: { 'content-type': 'application/json' },
		data: '{not json'
	});
	expect(malformed.status()).toBe(400);
	const body = await malformed.text();
	expect(body).toContain('invalid_request');
	expect(body).not.toMatch(/SyntaxError|at .*\.js|node_modules/);

	const missing = await request.get('/api/v1/sessions/00000000-0000-4000-8000-000000000000');
	expect(missing.status()).toBe(404);
	expect(await missing.json()).toEqual({
		error: { code: 'not_found', message: 'Session not found' }
	});
});

test('active practice time is saved and shown on the summary', async ({ page, request }) => {
	await startSession(page);
	await answerCurrent(page, 0);
	const state = await sessionState(request, sessionIdOf(page));
	// The answer carried a checkpoint of the time spent on the page so far.
	expect(state.session.activeDurationMs).toBeGreaterThan(0);

	await page.getByRole('button', { name: 'Finish' }).click();
	await expect(page.getByTestId('summary-duration')).toHaveText(/^\d+ s$|min/);
});

test('cross-origin form submissions and API requests are refused', async ({ request }) => {
	const form = {
		timezone: 'UTC',
		theme: 'dark',
		defaultQuestionCount: '10',
		instrument: 'synth',
		volume: '0.5'
	};
	const crossSite = await request.post('/settings', {
		headers: { origin: 'http://evil.example' },
		form
	});
	expect(crossSite.status()).toBe(403);
	// A form body without any Origin header is what a cross-site form could send.
	const noOrigin = await request.post('/settings', { form });
	expect(noOrigin.status()).toBe(403);
	const api = await request.post('/api/v1/sessions', {
		headers: { origin: 'https://evil.example' },
		data: { requestId: crypto.randomUUID(), config: {} }
	});
	expect(api.status()).toBe(403);
	expect(await api.json()).toMatchObject({ error: { code: 'forbidden' } });
});
