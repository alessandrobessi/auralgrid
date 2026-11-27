/**
 * Same-origin check for browser mutations (roadmap §7.1, §11).
 *
 * Compares the `Origin` header's host with the request's host. The scheme is not compared:
 * adapter-node assumes `https` unless `ORIGIN` is configured, while a private instance is usually
 * served over plain HTTP. A cross-site page always has a different host. Requests without an
 * `Origin` header (non-browser clients) are allowed; SvelteKit separately blocks cross-site form
 * submissions.
 */
export function isAllowedOrigin(originHeader: string | null, requestUrl: URL): boolean {
	if (originHeader === null) return true;
	try {
		return new URL(originHeader).host === requestUrl.host;
	} catch {
		return false;
	}
}
