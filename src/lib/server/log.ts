/**
 * Server log (AG-024). One line per event on stdout/stderr, prefixed with `[auralgrid]`, with
 * `key=value` context. Unexpected errors get a short reference that is also returned to the
 * browser, so a user report can be matched to the full error (with stack) in the log. Request
 * bodies, SQL, and stack traces are logged only here, never sent to the browser.
 */

import { randomUUID } from 'node:crypto';

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogSink {
	info(...args: unknown[]): void;
	warn(...args: unknown[]): void;
	error(...args: unknown[]): void;
}

let sink: LogSink = console;

/** Replaces the output (tests). Returns a function that restores the previous sink. */
export function setLogSink(next: LogSink): () => void {
	const previous = sink;
	sink = next;
	return () => {
		sink = previous;
	};
}

function formatContext(context: Record<string, unknown>): string {
	return Object.entries(context)
		.filter(([, value]) => value !== undefined)
		.map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
		.join(' ');
}

export function log(
	level: LogLevel,
	message: string,
	context: Record<string, unknown> = {},
	error?: unknown
): void {
	const suffix = formatContext(context);
	const line = `[auralgrid] ${message}${suffix ? ` ${suffix}` : ''}`;
	if (error === undefined) sink[level](line);
	else sink[level](line, error);
}

/** A short random reference for an unexpected error (8 hex characters). */
export function errorReference(): string {
	return randomUUID().slice(0, 8);
}
