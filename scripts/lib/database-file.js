/**
 * Shared helpers for the database maintenance scripts (backup, restore). Plain Node ESM: they run
 * without a build, next to `db-migrate.js`.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';

/** Loads `.env` if present; variables already set in the environment take precedence. */
export function loadEnv() {
	if (existsSync('.env')) process.loadEnvFile('.env');
}

export function databasePath() {
	return resolve(process.env.DATABASE_PATH || './data/auralgrid.sqlite');
}

/** Row counts and an integrity check of a database file (opened read-only). */
export function inspect(file) {
	const db = new Database(file, { readonly: true, fileMustExist: true });
	try {
		const integrity = db.pragma('integrity_check', { simple: true });
		const tables = new Set(
			db
				.prepare("select name from sqlite_master where type = 'table'")
				.all()
				.map((row) => row.name)
		);
		const count = (table) =>
			tables.has(table) ? db.prepare(`select count(*) as n from "${table}"`).get().n : null;
		return {
			integrity,
			migrations: count('__drizzle_migrations'),
			counts: {
				users: count('users'),
				sessions: count('sessions'),
				questions: count('questions'),
				attempts: count('attempts'),
				settings: count('user_settings')
			},
			latestAttempt: tables.has('attempts')
				? (db.prepare('select max(answered_at) as t from attempts').get().t ?? null)
				: null
		};
	} finally {
		db.close();
	}
}

/** True when an AuralGrid server answers on the configured host and port. */
export async function serverIsRunning() {
	const host = process.env.HOST && process.env.HOST !== '0.0.0.0' ? process.env.HOST : '127.0.0.1';
	const port = process.env.PORT || '3000';
	try {
		const response = await fetch(`http://${host}:${port}/`, { signal: AbortSignal.timeout(1500) });
		return response.status < 500;
	} catch {
		return false;
	}
}

export const timestamp = (date = new Date()) =>
	date.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
