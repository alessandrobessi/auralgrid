/**
 * Data export (AG-036): row counts and fields match the database, escaping is safe, Unicode
 * survives, filters work, and exporting changes nothing.
 */

import { afterEach, describe, expect, it } from 'vitest';
import {
	CSV_COLUMNS,
	createExportService,
	parseExportFilters
} from '#lib/server/services/export.js';
import { ServiceError } from '#lib/server/services/errors.js';
import { createScenario, uuid, type TestDatabase } from './helpers.js';

let handle: TestDatabase;
afterEach(() => handle?.cleanup());

const timezone = 'Europe/Rome';

/** Minimal RFC 4180 parser for checking the output (quotes, doubled quotes, CRLF). */
function parseCsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === '"' && text[i + 1] === '"') {
				field += '"';
				i++;
			} else if (c === '"') quoted = false;
			else field += c;
		} else if (c === '"') quoted = true;
		else if (c === ',') {
			row.push(field);
			field = '';
		} else if (c === '\r' && text[i + 1] === '\n') {
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
			i++;
		} else field += c;
	}
	return rows;
}

function seed() {
	const scenario = createScenario();
	handle = scenario.handle;
	const { practise, training, userId } = scenario;
	// Custom configurations whose preset ID is user-controlled text.
	practise(
		'basic-intervals',
		'2026-11-20T09:00:00Z',
		[
			{ at: '2026-11-20T09:01:00Z', answer: true, responseTimeMs: 1234, replayCount: 2 },
			{ at: '2026-11-20T09:02:00Z', answer: false, responseTimeMs: null }
		],
		{ config: { presetId: '=HYPERLINK("http://x","y")' } }
	);
	practise('triads', '2026-11-21T22:30:00Z', [['2026-11-21T23:30:00Z', true]], {
		config: { presetId: 'Ünïcødé, "quoted" ♭' }
	});
	practise('major-vs-minor-scales', '2026-11-22T10:00:00Z', [['2026-11-22T10:01:00Z', false]]);
	// A running assessment with one answer: left out of both exports.
	const running = training.createAssessment(userId, {
		requestId: uuid(900),
		protocolId: 'interval-foundation-v1'
	}).session.id;
	const next = training.nextQuestion(userId, running);
	if (next.status !== 'question') throw new Error('expected a question');
	training.submitAnswer(userId, running, {
		questionId: next.question.id,
		selectedAnswer: next.question.options[0].id,
		responseTimeMs: 900,
		replayCount: 0
	});
	return {
		userId,
		exports: createExportService({ db: handle.db, now: () => Date.parse('2026-11-28T12:00:00Z') })
	};
}

/** Every row of every table, to prove that exporting changes nothing. */
function snapshot() {
	const tables = handle.sqlite
		.prepare("select name from sqlite_master where type = 'table' order by name")
		.all() as { name: string }[];
	return Object.fromEntries(
		tables.map(({ name }) => [
			name,
			handle.sqlite.prepare(`select * from "${name}" order by rowid`).all()
		])
	);
}

describe('CSV export (AG-036)', () => {
	it('has one row per disclosed attempt with fields matching the database', () => {
		const { userId, exports } = seed();
		const rows = parseCsv(exports.attemptsCsv(userId, timezone));
		expect(rows[0]).toEqual([...CSV_COLUMNS]);
		const records = rows
			.slice(1)
			.map((r) => Object.fromEntries(CSV_COLUMNS.map((c, i) => [c, r[i]])));
		expect(records).toHaveLength(4);

		const db = handle.sqlite
			.prepare(
				`select a.id, a.selected_answer_id as selected, a.is_correct, a.response_time_ms, a.replay_count,
				 a.answered_at, q.target_id as target, q.root_midi, q.actual_playback, q.sequence, s.id as session_id,
				 s.mode, s.exercise_version
				 from attempts a join questions q on q.id = a.question_id join sessions s on s.id = q.session_id
				 where s.mode = 'practice' order by a.answered_at`
			)
			.all() as Record<string, string | number | null>[];
		expect(records.map((r) => r.attempt_id)).toEqual(db.map((r) => r.id));
		for (const [i, row] of db.entries()) {
			expect(records[i]).toMatchObject({
				session_id: row.session_id,
				answered_at_utc: new Date(row.answered_at as number).toISOString(),
				target: row.target,
				selected: row.selected,
				is_correct: row.is_correct === 1 ? 'true' : 'false',
				response_time_ms: row.response_time_ms === null ? '' : String(row.response_time_ms),
				replay_count: String(row.replay_count),
				root_midi: String(row.root_midi),
				actual_playback: row.actual_playback,
				sequence: String(row.sequence),
				mode: 'practice',
				exercise_version: row.exercise_version,
				instrument: 'synth'
			});
		}
		// Local date in the profile timezone: 23:30 UTC on 21 Nov is 22 Nov in Rome.
		expect(records[2]).toMatchObject({ local_date: '2026-11-22', category: 'chord' });
		expect(records[0].target_label.length).toBeGreaterThan(0);
	});

	it('escapes quotes and commas, keeps Unicode, and neutralizes formulas', () => {
		const { userId, exports } = seed();
		const text = exports.attemptsCsv(userId, timezone);
		const rows = parseCsv(text);
		const preset = rows.slice(1).map((r) => r[CSV_COLUMNS.indexOf('preset_id')]);
		expect(preset).toContain('\'=HYPERLINK("http://x","y")');
		expect(preset).toContain('Ünïcødé, "quoted" ♭');
		expect(text).toContain('"Ünïcødé, ""quoted"" ♭"');
		expect(preset).toContain('major-vs-minor-scales@1');
		// No cell starts with a formula character.
		for (const row of rows) for (const cell of row) expect(cell).not.toMatch(/^[=+@]/);
	});

	it('applies date and category filters in the profile timezone', () => {
		const { userId, exports } = seed();
		const count = (params: string) =>
			parseCsv(
				exports.attemptsCsv(userId, timezone, parseExportFilters(new URLSearchParams(params)))
			).length - 1;
		expect(count('from=2026-11-22&to=2026-11-22')).toBe(2);
		expect(count('category=interval')).toBe(2);
		expect(count('to=2026-11-21')).toBe(2);
		expect(() => parseExportFilters(new URLSearchParams('from=2026-13-01'))).toThrow(ServiceError);
		expect(() => parseExportFilters(new URLSearchParams('from=2026-11-02&to=2026-11-01'))).toThrow(
			ServiceError
		);
		expect(() => parseExportFilters(new URLSearchParams('category=drums'))).toThrow(ServiceError);
	});
});

describe('JSON export (AG-036)', () => {
	it('is a versioned document whose counts match the database', () => {
		const { userId, exports } = seed();
		const document = JSON.parse(JSON.stringify(exports.json(userId))) as ReturnType<
			typeof exports.json
		>;
		expect(document).toMatchObject({
			format: 'auralgrid-export',
			schemaVersion: 1,
			exportedAt: '2026-11-28T12:00:00.000Z',
			profile: { id: userId, timezone: 'Europe/Rome' },
			excluded: { runningAssessments: 1 }
		});
		expect(document.protocols.map((p) => p.id).sort()).toEqual([
			'chord-foundation-v1',
			'interval-foundation-v1',
			'scale-foundation-v1'
		]);
		expect(document.sessions).toHaveLength(3);
		const questions = document.sessions.flatMap((s) => s.questions);
		expect(questions).toHaveLength(4);
		expect(questions.filter((q) => q.attempt !== null)).toHaveLength(4);
		const unicode = document.sessions.find((s) =>
			(s.config as { presetId?: string }).presetId?.startsWith('Ünï')
		);
		expect(unicode).toBeDefined();
		for (const question of questions) {
			expect(question.audio).toMatchObject({ instrument: 'synth' });
			expect((question.options as unknown[]).length).toBeGreaterThanOrEqual(2);
		}
	});
});

describe('exports are read-only (AG-036)', () => {
	it('leave every table unchanged', () => {
		const { userId, exports } = seed();
		const before = snapshot();
		const changes = handle.sqlite.prepare('select total_changes() as n').get();
		exports.attemptsCsv(userId, timezone);
		exports.json(userId);
		expect(snapshot()).toEqual(before);
		expect(handle.sqlite.prepare('select total_changes() as n').get()).toEqual(changes);
	});
});
