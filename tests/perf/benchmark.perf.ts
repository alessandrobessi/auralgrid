/**
 * Performance benchmark (roadmap §11, AG-048): 100 000 synthetic attempts over one year in a
 * temporary database, the dashboard, statistics, history, progress, recommendation, and export
 * queries timed through the real services, and the SQLite query plans of the main statements.
 *
 *   npm run bench     (writes docs/PERFORMANCE.md)
 *
 * The target (roadmap §11) is under 500 ms p95 for activity and statistics queries over a
 * one-year range with 100 000 attempts. Misses are reported, not hidden.
 */

import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import { getProtocol } from '#lib/core/assessments/protocols.js';
import { configFromPreset, getPreset } from '#lib/core/exercises/presets.js';
import { generateQuestion } from '#lib/core/exercises/registry.js';
import { seededRng } from '#lib/core/random.js';
import { createActivityService } from '#lib/server/services/activity.js';
import { createAssessmentService } from '#lib/server/services/assessments.js';
import { createExportService } from '#lib/server/services/export.js';
import { createHistoryService } from '#lib/server/services/history.js';
import { createProgressService } from '#lib/server/services/progress.js';
import { createRecommendationService } from '#lib/server/services/recommendations.js';
import { createStatisticsService } from '#lib/server/services/statistics.js';
import { createTestDatabase } from '../integration/helpers.js';

const ATTEMPTS = 100_000;
const PER_SESSION = 25;
const DAYS = 365;
const RUNS = 30;
const WARMUP = 3;
const TARGET_MS = 500;
const TIMEZONE = 'Europe/Rome';
const PRESETS = [
	'basic-intervals',
	'all-simple-intervals',
	'major-vs-minor-scales',
	'minor-scale-family',
	'modes',
	'triads',
	'seventh-chords'
];

it('measures representative queries on 100 000 attempts', () => {
	const handle = createTestDatabase();
	const now = Date.parse('2026-11-28T12:00:00Z');
	const rng = seededRng(42);
	const { sqlite, userId } = handle;

	// ------------------------------------------------------------------ seed
	const seedStart = performance.now();
	const templates = new Map(
		PRESETS.map((id) => {
			const config = configFromPreset(getPreset(id)!, 20);
			const questions = Array.from({ length: 40 }, (_, i) =>
				generateQuestion(config, {
					target: config.answerPool[i % config.answerPool.length],
					rng
				})
			);
			return [id, { config, questions }] as const;
		})
	);
	const exerciseVersion = (exerciseId: string) =>
		(
			sqlite
				.prepare('select current_version as v from exercise_definitions where id = ?')
				.get(exerciseId) as { v: string }
		).v;
	const insertSession = sqlite.prepare(
		`insert into sessions (id, user_id, exercise_id, exercise_version, mode, config_json, status,
		 started_at, ended_at, active_duration_ms, assessment_protocol_id, creation_request_id)
		 values (?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?)`
	);
	const insertQuestion = sqlite.prepare(
		`insert into questions (id, session_id, sequence, target_id, root_midi, actual_playback,
		 audio_json, options_json, generator_version, catalog_version, issued_at)
		 values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
	);
	const insertAttempt = sqlite.prepare(
		`insert into attempts (id, question_id, selected_answer_id, is_correct, response_time_ms,
		 replay_count, answered_at) values (?, ?, ?, ?, ?, ?, ?)`
	);
	const sessionsCount = ATTEMPTS / PER_SESSION;
	sqlite.transaction(() => {
		for (let s = 0; s < sessionsCount; s++) {
			const presetId = PRESETS[Math.floor(rng() * PRESETS.length)];
			const { config, questions } = templates.get(presetId)!;
			const assessment = s % 50 === 0 && config.category === 'interval';
			const protocol = assessment ? getProtocol('interval-foundation-v1')! : null;
			const sessionConfig = protocol ? protocol.config : config;
			const start = now - Math.floor(rng() * DAYS * 86_400_000) - 3_600_000;
			const id = randomUUID();
			insertSession.run(
				id,
				userId,
				sessionConfig.exerciseId,
				exerciseVersion(sessionConfig.exerciseId),
				protocol ? 'assessment' : s % 4 === 0 ? 'adaptive' : 'practice',
				JSON.stringify(sessionConfig),
				start,
				start + PER_SESSION * 6000,
				PER_SESSION * 5000,
				protocol?.id ?? null,
				randomUUID()
			);
			for (let q = 0; q < PER_SESSION; q++) {
				const question = questions[Math.floor(rng() * questions.length)];
				const questionId = randomUUID();
				const at = start + (q + 1) * 6000;
				insertQuestion.run(
					questionId,
					id,
					q + 1,
					question.target,
					question.rootMidi,
					question.actualPlayback,
					JSON.stringify(question.audio),
					JSON.stringify(question.options),
					question.generatorVersion,
					question.catalogVersion,
					at - 3000
				);
				const correct = rng() < 0.78;
				const selected = correct
					? question.target
					: question.options.find((o) => o.id !== question.target)!.id;
				insertAttempt.run(
					randomUUID(),
					questionId,
					selected,
					correct ? 1 : 0,
					800 + Math.floor(rng() * 3000),
					rng() < 0.2 ? 1 : 0,
					at
				);
			}
		}
	})();
	sqlite.exec('analyze');
	const seedMs = performance.now() - seedStart;
	const counts = sqlite
		.prepare(
			'select (select count(*) from sessions) as sessions, (select count(*) from questions) as questions, (select count(*) from attempts) as attempts'
		)
		.get() as { sessions: number; questions: number; attempts: number };

	// ------------------------------------------------------------------ measure
	const db = handle.db;
	const clock = () => now;
	const activity = createActivityService({ db, now: clock });
	const statistics = createStatisticsService({ db, now: clock });
	const history = createHistoryService({ db });
	const assessments = createAssessmentService({ db, now: clock });
	const progress = createProgressService({ db, assessments, now: clock });
	const recommendations = createRecommendationService({ db, now: clock });
	const exports = createExportService({ db, now: clock });

	interface Row {
		name: string;
		target: boolean;
		p50: number;
		p95: number;
		max: number;
	}
	const rows: Row[] = [];
	function measure(
		name: string,
		fn: () => unknown,
		options: { target?: boolean; runs?: number } = {}
	) {
		const runs = options.runs ?? RUNS;
		for (let i = 0; i < Math.min(WARMUP, runs); i++) fn();
		const times: number[] = [];
		for (let i = 0; i < runs; i++) {
			const start = performance.now();
			fn();
			times.push(performance.now() - start);
		}
		times.sort((a, b) => a - b);
		const pick = (q: number) => times[Math.min(times.length - 1, Math.ceil(q * times.length) - 1)];
		rows.push({
			name,
			target: options.target ?? false,
			p50: pick(0.5),
			p95: pick(0.95),
			max: times.at(-1)!
		});
	}

	measure(
		'Dashboard activity, 12 weeks',
		() => activity.getActivity(userId, { timezone: TIMEZONE, period: '12w' }),
		{ target: true }
	);
	measure(
		'Dashboard activity, 1 year',
		() => activity.getActivity(userId, { timezone: TIMEZONE, period: '1y' }),
		{ target: true }
	);
	measure(
		'Statistics, 365 days, all categories',
		() => statistics.getStatistics(userId, { timezone: TIMEZONE, filters: { range: '365d' } }),
		{ target: true }
	);
	measure(
		'Statistics, 365 days, chords (with confusion matrix)',
		() =>
			statistics.getStatistics(userId, {
				timezone: TIMEZONE,
				filters: { range: '365d', category: 'chord' }
			}),
		{ target: true }
	);
	measure(
		'Statistics, 30 days, one configuration',
		() =>
			statistics.getStatistics(userId, {
				timezone: TIMEZONE,
				filters: { range: '30d', configuration: 'triads@1' }
			}),
		{ target: true }
	);
	measure(
		'Statistics, all time',
		() => statistics.getStatistics(userId, { timezone: TIMEZONE, filters: { range: 'all' } }),
		{ target: true }
	);
	measure('History, first page', () => history.listSessions(userId, { timezone: TIMEZONE }));
	measure('History, filtered by category and month', () =>
		history.listSessions(userId, {
			timezone: TIMEZONE,
			filters: { category: 'scale', from: '2026-06-01', to: '2026-06-30' }
		})
	);
	measure('Daily recommendation (90 days)', () => recommendations.daily(userId));
	measure('Progress and mastery (90 days)', () => progress.overview(userId, TIMEZONE));
	measure('Assessment overview', () => assessments.overview(userId, TIMEZONE));
	measure('CSV export, all answers', () => exports.attemptsCsv(userId, TIMEZONE), { runs: 3 });

	const plan = (sql: string, ...params: unknown[]) =>
		(sqlite.prepare(`explain query plan ${sql}`).all(...params) as { detail: string }[])
			.map((row) => row.detail)
			.join('; ');
	const since = now - DAYS * 86_400_000;
	const plans = {
		'Attempts in a date range with session and exercise (activity, statistics)': plan(
			`select a.answered_at, a.is_correct, e.category from attempts a
			 join questions q on q.id = a.question_id join sessions s on s.id = q.session_id
			 join exercise_definitions e on e.id = s.exercise_id
			 where s.user_id = ? and a.answered_at >= ? and a.answered_at < ? order by a.answered_at`,
			userId,
			since,
			now
		),
		'History page (sessions with counts)': plan(
			`select s.id, count(a.id) from sessions s
			 join exercise_definitions e on e.id = s.exercise_id
			 left join questions q on q.session_id = s.id left join attempts a on a.question_id = q.id
			 where s.user_id = ? group by s.id order by s.started_at desc, s.id desc limit 20`,
			userId
		)
	};

	// ------------------------------------------------------------------ report
	const cpu = cpus()[0]?.model ?? 'unknown';
	const fmt = (ms: number) => ms.toFixed(1);
	const misses = rows.filter((r) => r.target && r.p95 >= TARGET_MS);
	const report = [
		'# Performance benchmark',
		'',
		'Generated by `npm run bench` (`tests/perf/benchmark.perf.ts`). Roadmap §11 target: activity and',
		`statistics queries under ${TARGET_MS} ms p95 with 100 000 attempts over one year.`,
		'',
		'## Machine and dataset',
		'',
		`- Machine: ${cpu}, ${cpus().length} logical cores, ${(totalmem() / 2 ** 30).toFixed(0)} GiB RAM, ${platform()} ${release()} (${arch()})`,
		`- Runtime: Node ${process.version}, better-sqlite3 (WAL), one connection`,
		`- Dataset: ${counts.attempts.toLocaleString('en-GB')} attempts, ${counts.questions.toLocaleString('en-GB')} questions, ${counts.sessions.toLocaleString('en-GB')} sessions over ${DAYS} days; ${PRESETS.length} presets, a quarter adaptive, 2% assessments; seeded in ${(seedMs / 1000).toFixed(1)} s`,
		`- Method: ${WARMUP} warm-up runs, then ${RUNS} timed runs per query (CSV export: 3) through the real services, timezone ${TIMEZONE}`,
		'',
		'## Results',
		'',
		'| Query | p50 (ms) | p95 (ms) | max (ms) | Target |',
		'| --- | ---: | ---: | ---: | --- |',
		...rows.map(
			(r) =>
				`| ${r.name} | ${fmt(r.p50)} | ${fmt(r.p95)} | ${fmt(r.max)} | ${r.target ? (r.p95 < TARGET_MS ? `met (< ${TARGET_MS} ms)` : `**missed** (≥ ${TARGET_MS} ms)`) : '—'} |`
		),
		'',
		misses.length === 0
			? 'Every activity and statistics query met the target.'
			: `Target misses: ${misses.map((m) => m.name).join('; ')}.`,
		'',
		'## Query plans',
		'',
		...Object.entries(plans).flatMap(([name, detail]) => [`- **${name}:** \`${detail}\``]),
		''
	].join('\n');
	writeFileSync(process.env.BENCH_REPORT ?? 'docs/PERFORMANCE.md', report);
	console.log(report);
	handle.cleanup();

	expect(counts.attempts).toBe(ATTEMPTS);
	expect(rows.length).toBeGreaterThan(0);
});
