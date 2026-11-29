/**
 * Applies pending database migrations to DATABASE_PATH (default ./data/auralgrid.sqlite).
 *
 * Usage: npm run db:migrate
 * Safe to run repeatedly. Never drops or resets data. The server also migrates on startup.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

// Load .env if present (variables already set in the environment take precedence).
if (existsSync('.env')) process.loadEnvFile('.env');
const file = resolve(process.env.DATABASE_PATH || './data/auralgrid.sqlite');
mkdirSync(dirname(file), { recursive: true });

const sqlite = new Database(file);
try {
	sqlite.pragma('foreign_keys = ON');
	sqlite.pragma('busy_timeout = 5000');
	sqlite.pragma('journal_mode = WAL');
	// Table rebuilds need foreign keys off; checked before enforcement resumes (ADR 0017).
	sqlite.pragma('foreign_keys = OFF');
	migrate(drizzle(sqlite), { migrationsFolder: resolve('drizzle') });
	const violations = sqlite.pragma('foreign_key_check');
	sqlite.pragma('foreign_keys = ON');
	if (violations.length > 0) throw new Error(`${violations.length} foreign-key violations`);
	console.log(`Database is up to date: ${file}`);
} catch (error) {
	console.error(
		`Migration failed for ${file}. The database was not modified beyond completed migrations.`
	);
	console.error(error);
	process.exitCode = 1;
} finally {
	sqlite.close();
}
