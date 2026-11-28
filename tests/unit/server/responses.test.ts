import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { errorResponse, handleApi, readJson } from '#lib/server/http/responses.js';
import { setLogSink } from '#lib/server/log.js';
import { ServiceError } from '#lib/server/services/errors.js';

function captureLogs() {
	const lines: { level: string; args: unknown[] }[] = [];
	const restore = setLogSink({
		info: (...args) => lines.push({ level: 'info', args }),
		warn: (...args) => lines.push({ level: 'warn', args }),
		error: (...args) => lines.push({ level: 'error', args })
	});
	return { lines, restore };
}

let restore: (() => void) | undefined;
afterEach(() => restore?.());

describe('API error responses (AG-024)', () => {
	it('keep the safe message, code, and details of expected errors', async () => {
		const logs = captureLogs();
		restore = logs.restore;
		const response = errorResponse(new ServiceError('conflict', 'Already answered', { a: 1 }), {
			method: 'POST',
			path: '/api/v1/sessions/x/answers'
		});
		expect(response.status).toBe(409);
		expect(await response.json()).toEqual({
			error: { code: 'conflict', message: 'Already answered', details: { a: 1 } }
		});
		expect(logs.lines[0].level).toBe('info');
		expect(String(logs.lines[0].args[0])).toMatch(/status=409 code=conflict/);
	});

	it('hide internals of unexpected errors and log them with a matching reference', async () => {
		const logs = captureLogs();
		restore = logs.restore;
		const internal = new Error('SqliteError: no such table: attempts at /srv/app/db.js:12');
		const response = errorResponse(internal, { method: 'POST', path: '/api/v1/sessions' });
		expect(response.status).toBe(500);
		const body = (await response.json()) as { error: Record<string, string> };
		expect(body.error.code).toBe('internal');
		expect(body.error.reference).toMatch(/^[0-9a-f]{8}$/);
		const text = JSON.stringify(body);
		expect(text).not.toMatch(/Sqlite|no such table|\/srv|\.js|stack/i);

		expect(logs.lines).toHaveLength(1);
		expect(logs.lines[0].level).toBe('error');
		expect(String(logs.lines[0].args[0])).toContain(`reference=${body.error.reference}`);
		expect(String(logs.lines[0].args[0])).toContain('path=/api/v1/sessions');
		expect(logs.lines[0].args[1]).toBe(internal);
	});

	it('convert thrown errors from handlers, and validate JSON bodies', async () => {
		restore = captureLogs().restore;
		const event = { request: new Request('http://x/api'), url: new URL('http://x/api') };
		const failing = await handleApi(event, () => {
			throw new TypeError('boom');
		});
		expect(failing.status).toBe(500);

		const bad = await handleApi(event, async () => {
			await readJson(
				new Request('http://x', { method: 'POST', body: '{"n":"x"}' }),
				z.strictObject({ n: z.number() })
			);
			return new Response();
		});
		expect(bad.status).toBe(400);
		expect(await bad.json()).toMatchObject({
			error: { code: 'invalid_request', details: { problems: [expect.stringMatching(/^n:/)] } }
		});
	});
});

describe('cancelled requests', () => {
	it('report a client cancellation instead of an unexpected error', async () => {
		const body = new ReadableStream({
			start(controller) {
				controller.error(new Error('aborted'));
			}
		});
		const request = new Request('http://localhost/api', {
			method: 'POST',
			body,
			duplex: 'half'
		} as RequestInit);
		await expect(readJson(request, z.object({}))).rejects.toMatchObject({
			code: 'client_closed',
			status: 400
		});
	});
});
