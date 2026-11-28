/**
 * Regenerates the README screenshots in docs/images/ from synthetic demo data.
 *
 *   npm run screenshots   (builds first)
 *
 * 1. Starts the production server on a temporary database (never DATABASE_PATH).
 * 2. Collects real generated questions (targets, options, audio) through the HTTP API.
 * 3. Stops the server and rebuilds the history directly in that temporary database: about four
 *    months of practice with plausible accuracy, response times, replays, a few systematic
 *    confusions, and weekly assessment runs. The data is synthetic and only for the pictures.
 * 4. Restarts the server and captures the pages with Playwright (light and dark, desktop and
 *    phone). The temporary directory is deleted at the end.
 */

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { chromium } from '@playwright/test';

const PORT = 4199;
const BASE = `http://127.0.0.1:${PORT}`;
const TIMEZONE = 'Europe/Rome';
const OUT = 'docs/images';
const dir = mkdtempSync(join(tmpdir(), 'auralgrid-screens-'));
const databasePath = join(dir, 'demo.sqlite');
const DAY = 86_400_000;

// Deterministic randomness so the pictures are stable between runs.
let seed = 20261128;
const random = () => {
	seed = (seed * 1103515245 + 12345) % 2 ** 31;
	return seed / 2 ** 31;
};
const pick = (items) => items[Math.floor(random() * items.length)];

let server;
async function startServer() {
	server = spawn(process.execPath, ['scripts/start.js'], {
		env: {
			...process.env,
			HOST: '127.0.0.1',
			PORT: String(PORT),
			DATABASE_PATH: databasePath,
			DEFAULT_TIMEZONE: TIMEZONE
		},
		stdio: 'ignore'
	});
	for (let i = 0; i < 100; i++) {
		try {
			if ((await fetch(BASE)).ok) return;
		} catch {
			/* not ready */
		}
		await new Promise((r) => setTimeout(r, 100));
	}
	throw new Error('Server did not start');
}
async function stopServer() {
	if (!server || server.exitCode !== null) return;
	const exited = new Promise((r) => server.once('exit', r));
	server.kill('SIGTERM');
	await exited;
}

async function api(path, body) {
	const response = await fetch(`${BASE}/api/v1${path}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json', origin: BASE },
		body: JSON.stringify(body ?? {})
	});
	if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
	return response.json();
}

const common = {
	rootMinMidi: 48,
	rootMaxMidi: 71,
	rootMode: 'random',
	instrument: 'synth',
	tempoBpm: 100,
	questionCount: null,
	mode: 'practice'
};
const PRESETS = [
	{
		exerciseId: 'interval-recognition',
		category: 'interval',
		playback: 'ascending',
		presetId: 'basic-intervals@1',
		answerPool: ['m3', 'M3', 'P4', 'P5', 'P8']
	},
	{
		exerciseId: 'interval-recognition',
		category: 'interval',
		playback: 'mixed',
		presetId: 'all-simple-intervals@1',
		answerPool: ['P1', 'm2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8']
	},
	{
		exerciseId: 'scale-recognition',
		category: 'scale',
		playback: 'ascending',
		presetId: 'major-vs-minor-scales@1',
		answerPool: ['major', 'natural-minor']
	},
	{
		exerciseId: 'scale-recognition',
		category: 'scale',
		playback: 'ascending',
		presetId: 'minor-scale-family@1',
		answerPool: ['natural-minor', 'harmonic-minor', 'melodic-minor']
	},
	{
		exerciseId: 'chord-recognition',
		category: 'chord',
		playback: 'harmonic',
		presetId: 'triads@1',
		answerPool: ['maj', 'min', 'dim', 'aug']
	},
	{
		exerciseId: 'chord-recognition',
		category: 'chord',
		playback: 'harmonic',
		presetId: 'seventh-chords@1',
		answerPool: ['maj7', 'min7', 'dom7', 'half-dim7']
	}
];
/** Plausible difficulty: probability of a correct answer per target, and favourite confusions. */
const SKILL = {
	P1: 0.97,
	P8: 0.93,
	P5: 0.88,
	P4: 0.82,
	M3: 0.8,
	m3: 0.78,
	TT: 0.75,
	M2: 0.7,
	m2: 0.72,
	M6: 0.6,
	m6: 0.58,
	m7: 0.62,
	M7: 0.66,
	major: 0.92,
	'natural-minor': 0.8,
	'harmonic-minor': 0.7,
	'melodic-minor': 0.55,
	maj: 0.93,
	min: 0.88,
	dim: 0.72,
	aug: 0.68,
	maj7: 0.78,
	min7: 0.6,
	dom7: 0.62,
	'half-dim7': 0.66
};
const CONFUSION = {
	min7: 'dom7',
	dom7: 'min7',
	'melodic-minor': 'major',
	M6: 'm6',
	m6: 'M6',
	aug: 'maj',
	P4: 'P5',
	m7: 'M6'
};

try {
	await startServer();

	// 1. Harvest real questions: 40 per preset (answers are discarded below).
	for (const preset of PRESETS) {
		const session = await api('/sessions', {
			requestId: randomUUID(),
			config: { ...common, ...preset }
		});
		for (let i = 0; i < 40; i++) {
			const next = await api(`/sessions/${session.id}/next`);
			await api(`/sessions/${session.id}/answers`, {
				questionId: next.question.id,
				selectedAnswer: next.question.options[0].id,
				responseTimeMs: 1000,
				replayCount: 0
			});
		}
	}
	await stopServer();

	// 2. Rebuild a believable history from the harvested questions.
	const db = new Database(databasePath);
	const userId = db.prepare('select id from users').get().id;
	const harvested = db
		.prepare(
			`select q.*, s.config_json, s.exercise_id, s.exercise_version from questions q join sessions s on s.id = q.session_id`
		)
		.all();
	const pool = new Map();
	for (const q of harvested) {
		const key = JSON.parse(q.config_json).presetId;
		if (!pool.has(key)) pool.set(key, []);
		pool.get(key).push(q);
	}
	db.exec(
		'delete from session_activity; delete from attempts; delete from questions; delete from sessions;'
	);

	const insertSession = db.prepare(
		`insert into sessions (id, user_id, exercise_id, exercise_version, mode, config_json, status, started_at, ended_at, active_duration_ms, assessment_protocol_id, creation_request_id)
		 values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	);
	const insertQuestion = db.prepare(
		`insert into questions (id, session_id, sequence, target_id, root_midi, actual_playback, audio_json, options_json, generator_version, catalog_version, issued_at)
		 values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	);
	const insertAttempt = db.prepare(
		`insert into attempts (id, question_id, selected_answer_id, is_correct, response_time_ms, replay_count, answered_at) values (?, ?, ?, ?, ?, ?, ?)`
	);

	function answerFor(question, progress) {
		const options = JSON.parse(question.options_json).map((o) => o.id);
		const p = Math.min(0.98, (SKILL[question.target_id] ?? 0.75) + 0.12 * progress - 0.06);
		if (random() < p) return question.target_id;
		const confused = CONFUSION[question.target_id];
		if (confused && options.includes(confused) && random() < 0.7) return confused;
		return pick(options.filter((id) => id !== question.target_id));
	}

	function addSession({
		start,
		config,
		questions,
		mode = 'practice',
		protocolId = null,
		progress
	}) {
		const id = randomUUID();
		let t = start;
		const rows = questions.map((q, index) => {
			t += 4000 + Math.floor(random() * 6000);
			const selected = answerFor(q, progress);
			const replays =
				mode === 'assessment' ? 0 : random() < 0.25 ? 1 + Math.floor(random() * 2) : 0;
			const response = 900 + Math.floor(random() * 2600) + replays * 1500;
			return { q, index, selected, replays, response, at: t };
		});
		const end = t + 2000;
		const finite = config.questionCount ?? null;
		const status = finite !== null && questions.length < finite ? 'incomplete' : 'completed';
		insertSession.run(
			id,
			userId,
			questions[0].exercise_id,
			questions[0].exercise_version,
			mode,
			JSON.stringify(config),
			status,
			start,
			end,
			Math.round((end - start) * 0.9),
			protocolId,
			randomUUID()
		);
		for (const row of rows) {
			const qid = randomUUID();
			insertQuestion.run(
				qid,
				id,
				row.index + 1,
				row.q.target_id,
				row.q.root_midi,
				row.q.actual_playback,
				row.q.audio_json,
				row.q.options_json,
				row.q.generator_version,
				row.q.catalog_version,
				row.at - 3000
			);
			insertAttempt.run(
				randomUUID(),
				qid,
				row.selected,
				row.selected === row.q.target_id ? 1 : 0,
				row.response,
				row.replays,
				row.at
			);
		}
	}

	const now = Date.now();
	db.transaction(() => {
		for (let back = 120; back >= 0; back--) {
			const weekday = new Date(now - back * DAY).getDay();
			const practiceChance = back < 10 ? 0.95 : weekday === 0 ? 0.35 : 0.72;
			if (random() > practiceChance) continue;
			const progress = (120 - back) / 120;
			const sessionsToday = 1 + (random() < 0.35 ? 1 : 0) + (random() < 0.1 ? 1 : 0);
			for (let s = 0; s < sessionsToday; s++) {
				const presetKey = pick([...pool.keys()]);
				const preset = PRESETS.find((p) => p.presetId === presetKey);
				const length = pick([10, 20, 20, 20, 50]);
				const count = random() < 0.12 ? Math.floor(length * 0.6) : length;
				const questions = Array.from({ length: count }, () => pick(pool.get(presetKey)));
				const start =
					now -
					back * DAY -
					(back === 0 ? 3 * 3_600_000 : 0) +
					(8 + s * 3) * 3_600_000 -
					12 * 3_600_000;
				addSession({
					start: Math.min(start, now - 600_000),
					config: { ...common, ...preset, questionCount: length },
					questions,
					progress
				});
			}
		}
		// Weekly assessments: one interval foundation run per week, improving slowly.
		const protocol = db
			.prepare("select * from assessment_protocols where id = 'interval-foundation-v1'")
			.get();
		const blueprint = JSON.parse(protocol.blueprint_json);
		const intervalPool = pool.get('basic-intervals@1');
		for (let week = 15; week >= 0; week--) {
			if (week === 6) continue; // a missed week stays a gap
			const progress = (15 - week) / 15;
			const questions = blueprint.map(
				(item) => intervalPool.find((q) => q.target_id === item.target) ?? intervalPool[0]
			);
			addSession({
				start: now - week * 7 * DAY - 2 * DAY + 10 * 3_600_000 - (week === 0 ? 3 * DAY : 0),
				config: JSON.parse(protocol.config_json),
				questions,
				mode: 'assessment',
				protocolId: protocol.id,
				progress
			});
		}
	})();
	db.close();

	// 3. Screenshots.
	await startServer();
	const browser = await chromium.launch();
	async function shot(
		name,
		path,
		{ scheme = 'light', width = 1280, height = 860, full = false, prepare, element } = {}
	) {
		const context = await browser.newContext({
			viewport: { width, height },
			colorScheme: scheme,
			deviceScaleFactor: 2
		});
		await context.addInitScript(() => localStorage.setItem('auralgrid:audio', 'silent'));
		const page = await context.newPage();
		await page.goto(BASE + path);
		await page.waitForLoadState('networkidle');
		if (prepare) await prepare(page);
		if (element) await page.locator(element).screenshot({ path: join(OUT, name) });
		else await page.screenshot({ path: join(OUT, name), fullPage: full });
		await context.close();
		console.log('wrote', join(OUT, name));
	}
	await shot('screenshot-dashboard-light.png', '/', { full: false, height: 1180 });
	await shot('screenshot-dashboard-dark.png', '/', { scheme: 'dark', height: 1180 });
	await shot('screenshot-statistics.png', '/statistics?range=30d', {
		height: 1500,
		prepare: async (page) => {
			const chart = page.getByTestId('chart-accuracy').getByRole('slider');
			const box = await chart.boundingBox();
			await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.5);
		}
	});
	await shot('screenshot-confusion.png', '/statistics?range=90d&category=chord&matrix=rows', {
		scheme: 'dark',
		element: 'section[aria-labelledby="confusion-heading"]'
	});
	await shot('screenshot-training.png', '/train/chord-recognition?preset=seventh-chords', {
		height: 900,
		prepare: async (page) => {
			await page.getByRole('button', { name: 'Start session' }).click();
			await page.getByTestId('progress').waitFor();
			await page.getByRole('button', { name: /Play/ }).click();
			const answers = page.getByRole('list', { name: 'Answers' }).getByRole('button');
			await answers.first().waitFor({ state: 'visible' });
			await page.waitForFunction(
				() => !document.querySelector('[aria-label="Answers"] button')?.hasAttribute('disabled')
			);
			await answers.nth(2).click();
			await page
				.getByTestId('feedback')
				.filter({ hasText: /Correct|Incorrect/ })
				.waitFor();
			// Let the answer highlight transitions finish.
			await page.waitForTimeout(400);
		}
	});
	await shot('screenshot-progress.png', '/progress', { height: 1400 });
	await shot('screenshot-mobile.png', '/', { width: 390, height: 844, scheme: 'dark' });
	await browser.close();
} finally {
	await stopServer();
	rmSync(dir, { recursive: true, force: true });
}
