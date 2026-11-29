# ADR 0016 — Deployment, backup and restore, and release candidate

- Status: Accepted
- Date: 2026-11-29
- Roadmap references: §11, §14.2, §14.3, M12 (AG-050–AG-054)

## Context

v1.0 must be a durable private deployment. Data must survive restarts and container replacement,
and backups must be verified as restorable. The roadmap fixes the topology (one Node process, one
SQLite data directory). It leaves the container layout, the backup mechanism, and the restore
safeguards to this milestone.

## Decision

- **Node deployment.** `scripts/start.js` loads `.env` and binds to loopback unless `HOST` is set.
  - It validates `PORT`, `DATABASE_PATH`, `DEFAULT_TIMEZONE`, and `ORIGIN`, and exits with a
    clear message if any is invalid.
  - It warns when `HOST` exposes the server on every interface outside a container.
  - Migrations run at startup in one process. On failure the server stops and nothing is
    deleted (ADR 0007).
- **Docker.** A multi-stage `Dockerfile` (`node:24.22.3-bookworm-slim`):
  - **Build stage:** `npm ci` of the exact lockfile, then build and `npm prune --omit=dev`.
  - **Runtime stage:** only the server build, production `node_modules` (with the compiled
    better-sqlite3), migrations, and maintenance scripts.
  - **Runtime:** the unprivileged `node` user, `/data` as a volume, and a health check on the
    home page.
  - **Networking:** inside the container the server listens on `0.0.0.0`, which is required for
    port publishing. `compose.yaml` publishes it on **127.0.0.1:3000 only**, with a named data
    volume.
- **Backup** (`npm run db:backup`): SQLite's online backup API via better-sqlite3.
  - It is consistent while the server runs, including committed pages still in the WAL.
  - Each backup is checked with `integrity_check`, and a `.json` report of row counts is written
    beside it.
  - Copying the `.sqlite` file of a live server is documented as unsafe.
- **Restore** (`npm run db:restore -- <file>`):
  - Refuses while a server answers on `HOST`/`PORT`, because restoring under a live server would
    lose data.
  - Refuses files that fail `integrity_check` or lack AuralGrid tables.
  - Moves the current database and its `-wal`/`-shm` files to `.pre-restore-<time>`, never
    deleting them, then copies the backup in and prints counts to compare with the report.
  - Newer migrations apply when the server starts. With Docker, restore runs in a one-off
    container while the service is stopped.
- **Release.** v1.0.0 is prepared as a **release candidate** (`CHANGELOG.md`,
  `docs/RELEASE_NOTES_v1.0.0.md`). The final release, its tag, and the licence need the
  maintainer's approval. Manual gates (listening, MVP walkthrough, screen reader) are listed as
  open, not as passed.

## Consequences

- The same image runs anywhere with Docker. The data stays in one volume, which must be backed up
  with the script, not by copying files from a running container.
- Restore is deliberately conservative. Disk usage grows with each `.pre-restore-*` copy, and the
  user deletes old copies when no longer needed.
- Public exposure still needs authentication and a security review (ADR 0001); nothing in this
  deployment changes that.
