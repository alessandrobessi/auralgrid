import { describe, expect, it } from 'vitest';
import { isAllowedOrigin } from '#lib/server/http/origin.js';

describe('isAllowedOrigin', () => {
	const url = new URL('https://127.0.0.1:3000/api/v1/sessions');

	it('allows the same host regardless of the assumed scheme', () => {
		expect(isAllowedOrigin('http://127.0.0.1:3000', url)).toBe(true);
		expect(isAllowedOrigin('https://127.0.0.1:3000', url)).toBe(true);
	});

	it('allows requests without an Origin header', () => {
		expect(isAllowedOrigin(null, url)).toBe(true);
	});

	it('rejects other hosts, ports, and malformed or opaque origins', () => {
		expect(isAllowedOrigin('https://evil.example', url)).toBe(false);
		expect(isAllowedOrigin('http://127.0.0.1:3001', url)).toBe(false);
		expect(isAllowedOrigin('http://localhost:3000', url)).toBe(false);
		expect(isAllowedOrigin('null', url)).toBe(false);
		expect(isAllowedOrigin('not a url', url)).toBe(false);
	});

	it('refuses form-like bodies without an Origin header (what a cross-site form could send)', () => {
		expect(isAllowedOrigin(null, url, 'application/x-www-form-urlencoded')).toBe(false);
		expect(isAllowedOrigin(null, url, 'multipart/form-data; boundary=x')).toBe(false);
		expect(isAllowedOrigin(null, url, 'Text/Plain;charset=UTF-8')).toBe(false);
		expect(isAllowedOrigin(null, url, 'application/json')).toBe(true);
		expect(isAllowedOrigin('http://127.0.0.1:3000', url, 'multipart/form-data')).toBe(true);
	});
});
