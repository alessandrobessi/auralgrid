/**
 * Backup and restore (AG-051): the real scripts, run as a user would, against temporary files.
 */

import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { createScenario, type TestDatabase } from './helpers.js';

let handle: TestDatabase | undefined;
const dirs: string[] = [];
let server: ChildProcess | undefined;
afterEach(() => {
	handle?.cleanup();
	handle = undefined;
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
	server?.kill();
	server = undefined;
});

function tempDir() {
	const dir = mkdtempSync(join(tmpdir(), 'auralgrid-backup-'));
	dirs.push(dir);
	return dir;
}

/** Runs a maintenance script; returns its output and exit status. */
function run(script: string, args: string[], env: Record<string, string>) {
	try {
		const stdout = execFileSync(process.execPath, [`scripts/${script}`, ...args], {
			env: { ...process.env, PORT: '1', HOST: '127.0.0.1', ...env },
			encoding: 'utf8',
			stdio: 'pipe'
		});
		return { status: 0, output: stdout };
	} catch (error) {
		const failure = error as { status: number; stdout: string; stderr: string };
		return { status: failure.status, output: failure.stdout + failure.stderr };
	}
}

const rows = (file: string, sql: string) => {
	const db = new Database(file, { readonly: true });
	try {
		return db.prepare(sql).all();
	} finally {
		db.close();
	}
};

function seed() {
	const scenario = createScenario();
	handle = scenario.handle;
	for (let day = 0; day < 3; day++) {
		scenario.practise(
			'triads',
			`2026-11-2${day}T09:00:00Z`,
			Array.from({ length: 12 }, (_, i): [string, boolean] => [
				`2026-11-2${day}T09:${String(i + 1).padStart(2, '0')}:00Z`,
				i % 3 !== 0
			])
		);
	}
	return scenario;
}

describe('backup and restore (AG-051)', () => {
	it('backs up a live database and restores it into a fresh environment with identical records', () => {
		const scenario = seed();
		// The connection stays open: recent commits may still be in the WAL, as with a running server.
		const backupDir = tempDir();
		const backupFile = join(backupDir, 'test-backup.sqlite');
		const backup = run('db-backup.js', [backupFile], { DATABASE_PATH: scenario.handle.file });
		expect(backup.status, backup.output).toBe(0);
		const report = JSON.parse(readFileSync(`${backupFile}.json`, 'utf8')) as {
			integrity: string;
			counts: Record<string, number>;
		};
		expect(report.integrity).toBe('ok');
		expect(report.counts).toMatchObject({ sessions: 3, questions: 36, attempts: 36, users: 1 });

		// Fresh environment: an empty data directory.
		const fresh = join(tempDir(), 'data', 'auralgrid.sqlite');
		const restore = run('db-restore.js', [backupFile], { DATABASE_PATH: fresh });
		expect(restore.status, restore.output).toBe(0);
		expect(restore.output).toContain('"attempts":36');

		const sample =
			'select a.id, a.selected_answer_id, a.is_correct, a.response_time_ms, a.answered_at, q.target_id, q.audio_json from attempts a join questions q on q.id = a.question_id order by a.id';
		expect(rows(fresh, sample)).toEqual(rows(scenario.handle.file, sample));
		expect(rows(fresh, 'select * from sessions order by id')).toEqual(
			rows(scenario.handle.file, 'select * from sessions order by id')
		);
	});

	it('moves the current database aside instead of deleting it', () => {
		const scenario = seed();
		const backupFile = join(tempDir(), 'b.sqlite');
		expect(run('db-backup.js', [backupFile], { DATABASE_PATH: scenario.handle.file }).status).toBe(
			0
		);

		// Restore over an existing (different) database.
		const other = createScenario();
		const target = other.handle.file;
		other.handle.close();
		const restore = run('db-restore.js', [backupFile], { DATABASE_PATH: target });
		expect(restore.status, restore.output).toBe(0);
		const kept = readdirSync(join(target, '..')).filter((name) => name.includes('.pre-restore-'));
		expect(kept.length).toBeGreaterThan(0);
		expect(rows(target, 'select count(*) as n from attempts')).toEqual([{ n: 36 }]);
		other.handle.cleanup();
	});

	it('refuses to restore while a server answers, or from a file that is not a backup', async () => {
		const scenario = seed();
		const backupFile = join(tempDir(), 'b.sqlite');
		expect(run('db-backup.js', [backupFile], { DATABASE_PATH: scenario.handle.file }).status).toBe(
			0
		);

		// A stand-in server in its own process (the scripts run synchronously in this one).
		const port = String(40_000 + Math.floor(Math.random() * 20_000));
		server = spawn(process.execPath, [
			'-e',
			`require('node:http').createServer((q, s) => s.end('ok')).listen(${port}, '127.0.0.1')`
		]);
		for (let i = 0; i < 50; i++) {
			if (
				await fetch(`http://127.0.0.1:${port}/`).then(
					() => true,
					() => false
				)
			)
				break;
			await new Promise((resolve) => setTimeout(resolve, 50));
		}
		const target = join(tempDir(), 'x.sqlite');
		const refused = run('db-restore.js', [backupFile], { DATABASE_PATH: target, PORT: port });
		expect(refused.status).toBe(1);
		expect(refused.output).toMatch(/Stop it before restoring/);
		expect(existsSync(target)).toBe(false);

		const notBackup = join(tempDir(), 'notes.txt');
		const empty = new Database(notBackup);
		empty.exec('create table t (x)');
		empty.close();
		const rejected = run('db-restore.js', [notBackup], { DATABASE_PATH: target });
		expect(rejected.status).toBe(1);
		expect(rejected.output).toMatch(/not an AuralGrid database/);
		expect(run('db-restore.js', [], { DATABASE_PATH: target }).output).toMatch(/Usage/);
	});
});
