/**
 * Dashboard and MVP verification (AG-026 – AG-028; E2E-01, E2E-08, E2E-13, E2E-14).
 *
 * These tests need exact counts, so they start their own production server with a brand-new
 * database (the shared e2e server is used by every other test in parallel), and restart it to
 * check persistence. They run once, in desktop Chromium, in order.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { answerCurrent, answers, startSession, trackErrors, useSilentAudio } from './helpers.js';

const PORT = 4183;
const BASE = `http://127.0.0.1:${PORT}`;
const TIMEZONE = 'Europe/Rome';
const dir = mkdtempSync(join(tmpdir(), 'auralgrid-e2e-fresh-'));
let server: ChildProcess | undefined;

async function startServer() {
	server = spawn(process.execPath, ['scripts/start.js'], {
		env: {
			...process.env,
			HOST: '127.0.0.1',
			PORT: String(PORT),
			DATABASE_PATH: join(dir, 'fresh.sqlite'),
			DEFAULT_TIMEZONE: TIMEZONE
		},
		stdio: 'ignore'
	});
	for (let i = 0; i < 100; i++) {
		try {
			if ((await fetch(BASE)).ok) return;
		} catch {
			/* not listening yet */
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error('The fresh server did not start');
}

async function stopServer() {
	if (!server || server.exitCode !== null) return;
	const exited = new Promise((resolve) => server!.once('exit', resolve));
	server.kill('SIGTERM');
	await exited;
}

const today = () =>
	new Intl.DateTimeFormat('en-CA', {
		timeZone: TIMEZONE,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(new Date());

test.describe.configure({ mode: 'serial' });
test.skip(
	({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
	'Runs once against its own server'
);
test.use({ baseURL: BASE });

// Only the project that runs these tests starts the server: workers of skipped projects must not
// start (or stop) a server on the same port.
const runsHere = (projectName: string, isMobile: boolean) =>
	projectName === 'chromium' && !isMobile;
test.beforeAll(async ({ isMobile }, testInfo) => {
	if (runsHere(testInfo.project.name, isMobile)) await startServer();
});
test.afterAll(async ({ isMobile }, testInfo) => {
	if (!runsHere(testInfo.project.name, isMobile)) return;
	await stopServer();
	rmSync(dir, { recursive: true, force: true });
});

const grids = ['overall', 'interval', 'scale', 'chord', 'progression'];
/** Correct answers per category, recorded by the AG-028 test for later tests (serial mode). */
let results = { interval: 0, scale: 0, chord: 0 };
const cell = (page: Page, grid: string, date: string) =>
	page.getByTestId(`grid-${grid}`).locator(`[data-date="${date}"]`);

/** Completes a 10-question session and returns its id and correct count. */
async function completeSession(page: Page, preset: string, exercise: string) {
	await startSession(page, preset, '10', exercise);
	const id = page.url().split('/').at(-1)!;
	let correct = 0;
	for (let i = 1; i <= 10; i++) {
		await answerCurrent(page, i % 2);
		if ((await page.getByTestId('feedback').innerText()).startsWith('Correct')) correct++;
		await page.getByRole('button', { name: i === 10 ? 'See results' : 'Next question' }).click();
	}
	await expect(page.getByTestId('session-status')).toHaveText('Completed');
	await expect(page.getByTestId('summary-score')).toHaveText(`${correct} / 10`);
	return { id, correct };
}

test('a fresh install shows valid empty grids and a clear start action (E2E-01)', async ({
	page
}) => {
	const errors = trackErrors(page);
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	await expect(page.getByTestId('first-run')).toBeVisible();
	await expect(
		page.getByTestId('first-run').getByRole('link', { name: 'Start training' })
	).toBeVisible();
	await expect(page.getByTestId('kpi-attempts')).toHaveText('0');
	await expect(page.getByTestId('kpi-accuracy')).toHaveText('—');
	await expect(page.getByTestId('kpi-streak')).toHaveText('0 days');
	await expect(page.getByTestId('kpi-practice')).toHaveText('—');

	// Four grids of 12 weeks; every in-range day is an explicit zero, later days are blank.
	for (const grid of grids) {
		const table = page.getByTestId(`grid-${grid}`);
		await expect(table.locator('tbody tr')).toHaveCount(7);
		const cells = table.locator('button[data-date]');
		const count = await cells.count();
		expect(count).toBeGreaterThan(77);
		expect(count).toBeLessThanOrEqual(84);
		await expect(table.locator('button[data-level="0"]')).toHaveCount(count);
	}
	await expect(cell(page, 'overall', today())).toHaveAttribute('aria-label', /No answers/);
	await expect(page.getByTestId('day-overall')).toHaveText('No answers');
	await expect(page.getByTestId('recent-sessions')).toHaveCount(0);
	await expect(page.getByTestId('activity-legend')).toContainText('60+');
	expect(errors).toEqual([]);
});

test('three completed exercises appear in grids, KPIs, and history, also after a restart (AG-028)', async ({
	page
}) => {
	test.setTimeout(120_000);
	const errors = trackErrors(page);
	await useSilentAudio(page);
	const interval = await completeSession(page, 'basic-intervals', 'interval-recognition');
	const scale = await completeSession(page, 'major-vs-minor-scales', 'scale-recognition');
	const chord = await completeSession(page, 'triads', 'chord-recognition');
	const correct = interval.correct + scale.correct + chord.correct;
	results = { interval: interval.correct, scale: scale.correct, chord: chord.correct };

	async function checkDashboard() {
		await page.goto('/');
		await expect(page.getByTestId('first-run')).toHaveCount(0);
		await expect(page.getByTestId('kpi-attempts')).toHaveText('30');
		await expect(page.getByTestId('kpi-accuracy')).toHaveText(
			`${((correct / 30) * 100).toFixed(1)}%`
		);
		await expect(page.getByTestId('kpi-active-days')).toHaveText('1');
		await expect(page.getByTestId('kpi-streak')).toHaveText('1 day');
		await expect(cell(page, 'overall', today())).toHaveAttribute('data-count', '30');
		await expect(cell(page, 'overall', today())).toHaveAttribute('data-level', '3');
		for (const [grid, result] of [
			['interval', interval],
			['scale', scale],
			['chord', chord]
		] as const) {
			await expect(cell(page, grid, today())).toHaveAttribute('data-count', '10');
			await expect(cell(page, grid, today())).toHaveAttribute('data-level', '2');
			await expect(page.getByTestId(`day-${grid}`)).toHaveText(
				new RegExp(`^10 answers, ${result.correct} correct`)
			);
		}
		await expect(page.getByTestId('day-overall')).toHaveText(
			new RegExp(`^30 answers, ${correct} correct`)
		);
		await expect(page.getByTestId('day-sessions')).toHaveText('3');

		// Recent sessions link to the right records, newest first.
		const recent = page.getByTestId('recent-sessions').locator('[data-session-id]');
		await expect(recent).toHaveCount(3);
		expect(
			await recent.evaluateAll((items) => items.map((item) => item.getAttribute('data-session-id')))
		).toEqual([chord.id, scale.id, interval.id]);
	}

	await checkDashboard();
	await stopServer();
	await startServer();
	await checkDashboard();

	// Day details link to the history of that date.
	await page.getByTestId('day-history-link').click();
	await expect(page).toHaveURL(new RegExp(`/history\\?from=${today()}&to=${today()}$`));
	await expect(page.getByTestId('history-total')).toHaveText('3 sessions match the filters');
	await page.getByTestId('history-table').locator(`[data-session-id="${scale.id}"] a`).click();
	await expect(page).toHaveURL(`/sessions/${scale.id}`);
	await expect(page.getByTestId('summary-score')).toHaveText(`${scale.correct} / 10`);
	expect(errors).toEqual([]);
});

test('statistics match the recorded answers and respect every filter (M07, E2E-09)', async ({
	page
}) => {
	const errors = trackErrors(page);
	const total = results.interval + results.scale + results.chord;
	const percent = (correct: number, attempts: number, digits = 1) =>
		`${((correct / attempts) * 100).toFixed(digits)}%`;

	await page.goto('/statistics');
	await page.waitForLoadState('networkidle');
	await expect(page.getByTestId('stat-attempts')).toHaveText('30');
	await expect(page.getByTestId('stat-accuracy')).toHaveText(percent(total, 30));
	// The silent engine plays once and the tests never replay.
	await expect(page.getByTestId('stat-replays')).toHaveText('0.00');
	await expect(page.getByTestId('stat-no-replay')).toHaveText(percent(total, 30));
	for (const [category, correct] of Object.entries(results)) {
		const row = page.getByTestId('category-table').locator(`[data-category="${category}"]`);
		await expect(row.locator('td').nth(0)).toHaveText('10');
		await expect(row.locator('td').nth(1)).toHaveText(percent(correct, 10, 0));
	}
	await expect(page.getByTestId('confusion-choose')).toBeVisible();

	// Today's bar holds every answer; the keyboard reads it out.
	const volume = page.getByTestId('chart-volume').getByRole('slider');
	await volume.focus();
	await page.keyboard.press('End');
	await expect(volume).toHaveAttribute('aria-valuetext', /Answers: 30\b/);
	await expect(page.getByTestId('chart-volume-tooltip')).toContainText('30');

	// Category drill-down: chord statistics, skills, and the confusion matrix agree.
	await page.getByTestId('category-table').getByRole('link', { name: 'Chords' }).click();
	await expect(page).toHaveURL(/category=chord/);
	await expect(page.getByTestId('stat-attempts')).toHaveText('10');
	await expect(page.getByTestId('stat-accuracy')).toHaveText(percent(results.chord, 10));
	const skillAnswers = await page
		.getByTestId('skills-table')
		.locator('tbody tr td:first-of-type')
		.allInnerTexts();
	expect(skillAnswers.map(Number).reduce((a, b) => a + b, 0)).toBe(10);

	await page.getByRole('link', { name: 'Counts' }).click();
	await expect(page).toHaveURL(/matrix=counts/);
	const counts = await page
		.getByTestId('confusion-table')
		.locator('td[data-count]')
		.evaluateAll((cells) => cells.map((cell) => Number(cell.getAttribute('data-count'))));
	expect(counts.reduce((a, b) => a + b, 0)).toBe(10);
	const diagonal = await page
		.getByTestId('confusion-table')
		.locator('tbody tr')
		.evaluateAll((rows) =>
			rows.map((row) => {
				const target = row.getAttribute('data-target');
				return Number(
					row.querySelector(`td[data-selected="${target}"]`)?.getAttribute('data-count') ?? 0
				);
			})
		);
	expect(diagonal.reduce((a, b) => a + b, 0)).toBe(results.chord);

	// A filter that matches nothing says so instead of showing zeros.
	await page.goto('/statistics?mode=assessment');
	await expect(page.getByTestId('statistics-empty')).toHaveText(/No answers match these filters/);
	await expect(page.getByTestId('stat-accuracy')).toHaveCount(0);

	// Filters from the form: one configuration, then a period.
	await page.goto('/statistics');
	await page.getByLabel('Configuration').selectOption({ label: 'Triads (v1)' });
	await page.locator('select[name="range"]').selectOption('7d');
	await page.getByRole('button', { name: 'Apply filters' }).click();
	await expect(page).toHaveURL(/configuration=triads%401/);
	await expect(page.getByTestId('stat-attempts')).toHaveText('10');
	expect(errors).toEqual([]);
});

test('grids align on identical dates and support keyboard navigation (AG-026, E2E-13)', async ({
	page
}) => {
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	const datesOf = (grid: string) =>
		page
			.getByTestId(`grid-${grid}`)
			.locator('[data-date], [data-out-of-range]')
			.evaluateAll((cells) =>
				cells.map(
					(c) => c.getAttribute('data-date') ?? `blank:${c.getAttribute('data-out-of-range')}`
				)
			);
	const overall = await datesOf('overall');
	for (const grid of grids.slice(1)) expect(await datesOf(grid)).toEqual(overall);
	// Visually aligned too: the same date sits at the same horizontal position in every grid.
	for (const date of [overall[0], today()]) {
		const xs = await Promise.all(
			grids.map(async (grid) => (await cell(page, grid, date).boundingBox())!.x)
		);
		expect(new Set(xs).size, `x positions of ${date}: ${xs.join(', ')}`).toBe(1);
	}

	// Each grid is one tab stop, on the selected date (today by default).
	const todayCell = cell(page, 'overall', today());
	await todayCell.focus();
	await expect(todayCell).toHaveAttribute('tabindex', '0');
	await expect(page.getByTestId('day-details')).toHaveAttribute('data-date', today());

	// Up = previous day, Left = previous week, End = today, Home = first day.
	const shift = (days: number) => {
		const [y, m, d] = today().split('-').map(Number);
		return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
	};
	await page.keyboard.press('ArrowUp');
	await expect(cell(page, 'overall', shift(-1))).toBeFocused();
	await expect(page.getByTestId('day-details')).toHaveAttribute('data-date', shift(-1));
	await page.keyboard.press('ArrowLeft');
	await expect(cell(page, 'overall', shift(-8))).toBeFocused();
	await expect(page.getByTestId('day-overall')).toHaveText('No answers');
	// The selection is shared: the same date is selected in every grid.
	await expect(cell(page, 'chord', shift(-8))).toHaveAttribute('aria-current', 'date');
	await page.keyboard.press('End');
	await expect(cell(page, 'overall', today())).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await expect(cell(page, 'overall', today())).toBeFocused();
	await page.keyboard.press('Home');
	const first = page.getByTestId('grid-overall').locator('button[data-date]').first();
	await expect(first).toBeFocused();

	// Tab leaves the grid and enters the next one on the selected date.
	await page.keyboard.press('Tab');
	await expect(
		page
			.getByTestId('grid-interval')
			.locator(`[data-date="${await first.getAttribute('data-date')}"]`)
	).toBeFocused();

	// Clicking selects a date too.
	await cell(page, 'scale', today()).click();
	await expect(page.getByTestId('day-details')).toHaveAttribute('data-date', today());
	await expect(page.getByTestId('day-scale')).toHaveText(/^10 answers/);
});

test('periods change the number of week columns', async ({ page }) => {
	await page.goto('/');
	const columns = () => page.getByTestId('grid-overall').locator('tbody tr').first().locator('td');
	await expect(columns()).toHaveCount(12);
	await page.getByRole('link', { name: 'Last 4 weeks' }).click();
	await expect(page).toHaveURL(/period=4w/);
	await expect(columns()).toHaveCount(4);
	await page.getByRole('link', { name: 'Last year' }).click();
	await expect(columns()).toHaveCount(53);
	await expect(page.getByTestId('kpi-attempts')).toHaveText('30');
	await expect(page.getByRole('link', { name: 'Last year' })).toHaveAttribute(
		'aria-current',
		'page'
	);
});

test('offers Resume for an active session and fits a phone screen', async ({ page }) => {
	await useSilentAudio(page);
	await startSession(page, 'basic-intervals', '10', 'interval-recognition');
	const id = page.url().split('/').at(-1)!;
	await answerCurrent(page, 0);

	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/?period=1y');
	const resume = page.getByTestId('resume');
	await expect(resume).toContainText('1 / 10 answered');
	await expect(page.getByTestId('kpi-attempts')).toHaveText('31');
	// The year view scrolls inside its container; the page itself never scrolls sideways.
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
	await resume.getByRole('link', { name: 'Resume' }).click();
	await expect(page).toHaveURL(`/sessions/${id}`);
	await expect(page.getByTestId('progress')).toHaveText(/Question 1 \/ 10/);
});

test('a weekly assessment hides feedback and score until it ends (M08, E2E-10)', async ({
	page
}) => {
	test.setTimeout(120_000);
	const errors = trackErrors(page);
	await useSilentAudio(page);
	await page.goto('/train');
	await page.waitForLoadState('networkidle');
	await page.getByRole('button', { name: 'Start Interval foundation' }).click();
	await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]{36}$/);
	const id = page.url().split('/').at(-1)!;
	await expect(page.getByTestId('assessment-rules')).toBeVisible();
	const play = page.getByRole('button', { name: /Play/ });

	for (let i = 1; i <= 20; i++) {
		await expect(page.getByTestId('progress')).toHaveText(`Question ${i} / 20`);
		await page.getByRole('button', { name: /Play/ }).click();
		await expect(answers(page).first()).toBeEnabled();
		// One play only: the button stays disabled, also after a reload.
		await expect(page.getByRole('button', { name: 'Played' })).toBeDisabled();
		if (i === 2) {
			await page.reload();
			await expect(answers(page).first()).toBeEnabled();
			await expect(page.getByRole('button', { name: 'Played' })).toBeDisabled();
		}
		await answers(page)
			.nth(i % 2)
			.click();
		await expect(page.getByTestId('feedback')).toContainText('Answer saved');
		await expect(page.getByTestId('feedback')).not.toContainText(/Correct|Incorrect/);
		await expect(answers(page).filter({ hasText: /Correct answer|Your answer/ })).toHaveCount(0);
		await expect(page.getByTestId('score')).toHaveText(`Answered: ${i}`);
		await page.getByRole('button', { name: i === 20 ? 'See results' : 'Next question' }).click();
	}
	await expect(play).toHaveCount(0);

	await expect(page.getByRole('heading', { name: 'Assessment results' })).toBeVisible();
	await expect(page.getByTestId('session-status')).toHaveText('Completed');
	await expect(page.getByTestId('assessment-protocol')).toContainText('interval-foundation-v1');
	await expect(page.getByTestId('assessment-protocol')).toContainText('20%');
	const score = await page.getByTestId('summary-score').innerText();
	const correct = Number(score.split(' / ')[0]);
	expect(score).toBe(`${correct} / 20`);

	// The weekly result appears on the dashboard and in the separate assessment trend.
	await page.goto('/');
	const card = page
		.getByTestId('weekly-assessments')
		.locator('[data-protocol="interval-foundation-v1"]');
	await expect(card.getByTestId('assessment-week')).toContainText(
		`This week: ${Math.round((correct / 20) * 100)}%`
	);
	await page.goto('/statistics');
	await expect(page.getByTestId('chart-interval-foundation-v1')).toBeVisible();
	await page.goto(`/sessions/${id}`);
	await expect(page.getByRole('link', { name: 'Assessments' })).toBeVisible();
	expect(errors).toEqual([]);
});

test('exports match the recorded data and download from Settings (M08, E2E-12)', async ({
	page
}) => {
	// 30 answers (three sessions) + 1 (the session left in progress) + 20 (the assessment).
	const csv = await page.request.get('/api/v1/export?format=csv');
	expect(csv.status()).toBe(200);
	expect(csv.headers()['content-type']).toBe('text/csv; charset=utf-8');
	expect(csv.headers()['content-disposition']).toMatch(/attachment; filename="auralgrid-attempts-/);
	const text = await csv.text();
	expect(text.charCodeAt(0)).toBe(0xfeff);
	const lines = text.slice(1).trimEnd().split('\r\n');
	expect(lines[0].split(',')[0]).toBe('attempt_id');
	expect(lines).toHaveLength(1 + 51);

	const json = await page.request.get('/api/v1/export?format=json');
	const document = (await json.json()) as {
		schemaVersion: number;
		sessions: { mode: string; questions: { attempt: unknown }[] }[];
	};
	expect(document.schemaVersion).toBe(1);
	expect(document.sessions).toHaveLength(5);
	expect(document.sessions.filter((s) => s.mode === 'assessment')).toHaveLength(1);
	expect(document.sessions.flatMap((s) => s.questions.filter((q) => q.attempt))).toHaveLength(51);
	expect((await page.request.get('/api/v1/export?format=xml')).status()).toBe(400);

	await page.goto('/settings');
	const download = page.waitForEvent('download');
	await page.getByRole('link', { name: 'Answers (CSV)' }).click();
	expect((await download).suggestedFilename()).toMatch(
		/^auralgrid-attempts-\d{4}-\d{2}-\d{2}\.csv$/
	);
});

test('the recommended practice starts an adaptive session that explains its picks (M09)', async ({
	page
}) => {
	const errors = trackErrors(page);
	await useSilentAudio(page);
	await page.goto('/');
	await page.waitForLoadState('networkidle');
	const card = page.getByTestId('recommendation');
	await expect(card).toBeVisible();
	await expect(page.getByTestId('recommendation-reason')).toContainText(/\d/);
	await card.getByRole('button').click();
	await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]{36}$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Adaptive · /);
	await answerCurrent(page, 0);
	await expect(page.getByTestId('selection-reason')).toContainText(
		/Balanced selection|Random pick|weaker answers|few answers/
	);

	// The configuration form offers adaptive mode for any preset.
	await page.goto('/train/scale-recognition?preset=major-vs-minor-scales');
	await page.waitForLoadState('networkidle');
	await page.getByRole('checkbox', { name: /Adaptive/ }).check();
	await page.getByRole('button', { name: 'Start session' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Adaptive · Scale recognition');

	await page.goto('/history?status=active');
	await expect(page.getByTestId('history-table')).toContainText('Adaptive');
	expect(errors).toEqual([]);
});

test('progress shows skill states with evidence, internal grades, and practice links (M10)', async ({
	page
}) => {
	const errors = trackErrors(page);
	await useSilentAudio(page);
	await page.goto('/');
	await page.getByRole('link', { name: 'Progress', exact: true }).click();
	await expect(page).toHaveURL(/\/progress$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
	await expect(page.getByTestId('progress-disclaimer')).toContainText('not music qualifications');

	// Three internal grades with their progress; later grades are not offered as goals.
	await expect(page.locator('[data-grade]')).toHaveCount(3);
	await expect(page.locator('[data-grade="foundations"]').getByTestId('grade-status')).toHaveText(
		/requirements met|Achieved/
	);
	await expect(
		page.getByText(/Harmony, Advanced perception, Mastery: not available yet/)
	).toBeVisible();

	// Few answers are labelled as insufficient evidence, never as Mastered.
	const basic = page.locator('[data-context]').filter({ hasText: 'Basic intervals' }).first();
	await expect(basic).toBeVisible();
	await expect(basic.locator('[data-state="mastered"]')).toHaveCount(0);
	await expect(basic.locator('[data-state="exploring"]').first()).toContainText('Exploring');
	await expect(basic.getByText('Not enough evidence').first()).toBeVisible();

	await basic.getByRole('button', { name: 'Practise Basic intervals (adaptive)' }).click();
	await expect(page).toHaveURL(/\/sessions\/[0-9a-f-]{36}$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Adaptive · Interval recognition'
	);
	expect(errors).toEqual([]);
});
