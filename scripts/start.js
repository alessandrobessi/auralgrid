/**
 * Starts the production server built by @sveltejs/adapter-node.
 *
 * adapter-node listens on 0.0.0.0 by default. AuralGrid is a private, unauthenticated
 * single-user application (ADR 0001), so this wrapper binds to loopback unless HOST is set
 * explicitly. All other adapter-node environment variables (PORT, ORIGIN, ...) pass through.
 */
process.env.HOST ??= '127.0.0.1';

await import('../build/index.js');
