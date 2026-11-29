/**
 * Restores a backup into DATABASE_PATH (roadmap §14.2, AG-051; ADR 0016).
 *
 * Usage: stop the server, then: npm run db:restore -- <backup file>
 *
 * 1. Refuses while a server answers on HOST/PORT (restoring under a running server loses data).
 * 2. Checks the backup (integrity_check, AuralGrid tables present).
 * 3. Moves the current database and its -wal/-shm files aside to
 *    <database>.pre-restore-<timestamp> (never deleted), then copies the backup into place.
 * 4. Prints the restored counts, to compare with the backup's .json report.
 * The server applies any newer migrations when it starts.
 */
import { copyFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { databasePath, inspect, loadEnv, serverIsRunning, timestamp } from './lib/database-file.js';

loadEnv();
const backup = process.argv[2] ? resolve(process.argv[2]) : null;
const target = databasePath();

async function main() {
	if (!backup) throw new Error('Usage: npm run db:restore -- <backup file>');
	if (!existsSync(backup)) throw new Error(`Backup not found: ${backup}`);
	if (await serverIsRunning()) {
		throw new Error('A server is answering on HOST/PORT. Stop it before restoring.');
	}
	const report = inspect(backup);
	if (report.integrity !== 'ok') throw new Error(`The backup is damaged: ${report.integrity}`);
	if (report.migrations === null || report.counts.sessions === null) {
		throw new Error('This file is not an AuralGrid database.');
	}

	mkdirSync(dirname(target), { recursive: true });
	const aside = `${target}.pre-restore-${timestamp()}`;
	for (const suffix of ['', '-wal', '-shm']) {
		if (existsSync(target + suffix)) renameSync(target + suffix, aside + suffix);
	}
	if (existsSync(aside)) console.log(`Previous database kept at: ${aside}`);
	copyFileSync(backup, target);

	const restored = inspect(target);
	console.log(`Restored ${backup} into ${target}`);
	console.log(`Counts: ${JSON.stringify(restored.counts)}`);
}

main().catch((error) => {
	console.error(`Restore failed: ${error.message}`);
	console.error('The current database was left in place unless the message above says otherwise.');
	process.exitCode = 1;
});
