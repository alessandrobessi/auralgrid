/**
 * Creates a consistent backup of DATABASE_PATH (roadmap §14.2, AG-051; ADR 0016).
 *
 * Usage: npm run db:backup [-- <destination file>]
 * Default destination: <data directory>/backups/auralgrid-<UTC timestamp>.sqlite
 *
 * Uses SQLite's online backup API through better-sqlite3, so it is safe while the server runs
 * (committed data in the WAL is included). Never copy only the .sqlite file of a running server.
 * The backup is checked (integrity_check) and its row counts are written next to it as JSON.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { databasePath, inspect, loadEnv, timestamp } from './lib/database-file.js';

loadEnv();
const source = databasePath();
const destination = resolve(
	process.argv[2] || join(dirname(source), 'backups', `auralgrid-${timestamp()}.sqlite`)
);

try {
	mkdirSync(dirname(destination), { recursive: true });
	const db = new Database(source, { fileMustExist: true });
	try {
		db.pragma('busy_timeout = 5000');
		await db.backup(destination);
	} finally {
		db.close();
	}
	const report = inspect(destination);
	if (report.integrity !== 'ok') {
		throw new Error(`The backup failed its integrity check: ${report.integrity}`);
	}
	writeFileSync(
		`${destination}.json`,
		JSON.stringify({ source, createdAt: new Date().toISOString(), ...report }, null, 2) + '\n'
	);
	console.log(`Backup written: ${destination}`);
	console.log(`Counts: ${JSON.stringify(report.counts)} (details in ${destination}.json)`);
} catch (error) {
	console.error(`Backup of ${source} failed. The database was not modified.`);
	console.error(error);
	process.exitCode = 1;
}
