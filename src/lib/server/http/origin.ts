/**
 * Same-origin check for every browser mutation: API requests and form actions (roadmap §7.1, §11;
 * ADR 0009).
 *
 * Compares the `Origin` header's host with the request's host. The scheme is not compared:
 * adapter-node assumes `https` unless `ORIGIN` is configured, while a private instance is usually
 * served over plain HTTP. A cross-site page always has a different host.
 *
 * Requests without an `Origin` header come from non-browser clients and are allowed, except
 * bodies a cross-site HTML form could send (`application/x-www-form-urlencoded`,
 * `multipart/form-data`, `text/plain`), which are refused as SvelteKit's own check would.
 */

const FORM_CONTENT_TYPES = [
	'application/x-www-form-urlencoded',
	'multipart/form-data',
	'text/plain'
];

export function isAllowedOrigin(
	originHeader: string | null,
	requestUrl: URL,
	contentType: string | null = null
): boolean {
	if (originHeader === null) {
		const type = contentType?.split(';')[0].trim().toLowerCase() ?? '';
		return !FORM_CONTENT_TYPES.includes(type);
	}
	try {
		return new URL(originHeader).host === requestUrl.host;
	} catch {
		return false;
	}
}
