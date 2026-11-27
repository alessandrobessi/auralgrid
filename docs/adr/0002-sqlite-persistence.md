# ADR 0002 — SQLite persistence with Drizzle migrations

- Status: Accepted (implementation in M03 / AG-011)
- Date: 2026-11-27
- Roadmap references: §2.1, §6, §14.2

## Context

The application has one user and one server process, needs durable storage that survives restarts,
and should be trivial to back up and self-host. Statistics are derived from individual attempt
records.

## Decision

- Use a single SQLite database file, accessed from the SvelteKit Node server through Drizzle ORM
  with versioned migrations in `drizzle/`.
- The database location is configured with `DATABASE_PATH` (default `./data/auralgrid.sqlite`).
  The containing directory is the application's **data directory**; nothing else writes user data.
- Foreign keys are enabled on every connection; multi-table changes use transactions; constraints
  enforce one scored attempt per question and unique question sequences per session.
- Timestamps are UTC Unix milliseconds; the profile stores an IANA timezone.
- Committed attempts joined to their question and session are the source of truth for statistics.
  Any cache or aggregate must be rebuildable from them.
- The concrete Node SQLite driver (e.g. `better-sqlite3` or the built-in `node:sqlite`) is chosen in
  AG-011 after verifying compatibility with the pinned Node version and npm's install-script policy
  (see ADR 0005), and recorded in a follow-up ADR.

## Consequences

- One application instance per database. Do not share a WAL database across containers or over a
  network filesystem, and do not deploy to an ephemeral serverless filesystem.
- Database files, WAL/SHM files, and backups are ignored by Git (`/data/`, `*.sqlite*`, `*.db*`).
- Tests use disposable databases, never `DATABASE_PATH`'s real file. Migrations never reset a live
  database automatically.
- A future multi-user/public deployment should re-evaluate PostgreSQL in a new ADR.
