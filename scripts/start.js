/**
 * Starts the production server built by @sveltejs/adapter-node.
 *
 * Loads `.env` if present (variables already set in the environment take precedence), validates
 * the configuration, and refuses to start with a clear message if it is invalid.
 *
 * adapter-node listens on 0.0.0.0 by default. AuralGrid is a private, unauthenticated
 * single-user application (ADR 0001), so this wrapper binds to loopback unless HOST is set
 * explicitly, and warns when it is set to listen on every interface outside a container. All
 * other adapter-node environment variables (PORT, ORIGIN, ...) pass through.
 */
import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');
process.env.HOST ??= '127.0.0.1';

const problems = [];
const port = process.env.PORT ?? '3000';
if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
	problems.push(`PORT must be a number from 1 to 65535 (got "${port}")`);
}
if (process.env.DATABASE_PATH !== undefined && process.env.DATABASE_PATH.trim() === '') {
	problems.push('DATABASE_PATH is set but empty');
}
const timezone = process.env.DEFAULT_TIMEZONE;
if (timezone) {
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: timezone });
	} catch {
		problems.push(`DEFAULT_TIMEZONE "${timezone}" is not a valid IANA timezone (e.g. Europe/Rome)`);
	}
}
if (process.env.ORIGIN) {
	try {
		new URL(process.env.ORIGIN);
	} catch {
		problems.push(
			`ORIGIN must be a full URL such as http://localhost:3000 (got "${process.env.ORIGIN}")`
		);
	}
}
if (problems.length > 0) {
	console.error('[auralgrid] Invalid configuration; the server was not started:');
	for (const problem of problems) console.error(`  - ${problem}`);
	process.exit(1);
}

const exposed = ['0.0.0.0', '::', '[::]'].includes(process.env.HOST);
if (exposed && process.env.AURALGRID_CONTAINER !== '1') {
	console.warn(
		'[auralgrid] Warning: HOST exposes this unauthenticated server on every network interface. ' +
			'Use it only on a trusted network (see "Security scope" in the README).'
	);
}

await import('../build/index.js');
