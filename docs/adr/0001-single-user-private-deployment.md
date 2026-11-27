# ADR 0001 — Single-user, private self-hosted deployment

- Status: Accepted
- Date: 2026-11-27
- Roadmap references: §1.2, §11 (Security, Privacy), §14.2

## Context

AuralGrid is a personal ear-training laboratory. The first release targets one musician who runs
the application locally or on a trusted private network. Authentication, registration, and
multi-tenant isolation would add significant scope without serving that user.

## Decision

- v1.0 is a single-user application with one local profile, seeded idempotently on the server.
- The server resolves the profile itself; client requests never choose a user ID.
- The schema keeps a `users` table and `user_id` foreign keys so multi-user support can be added
  later without rewriting historical data.
- The server binds to loopback by default (development and private production). Docker publishes
  to host loopback unless explicitly configured otherwise.
- No public registration, payments, social features, analytics trackers, telemetry, or external AI
  services.

## Consequences

- An instance must **not** be exposed to the public internet. Doing so requires a new ADR covering
  authentication, authorization, and a security review first.
- Mutating endpoints still validate input and use same-origin requests; "private" is not a reason
  to skip server-side validation.
- All training data stays on the host running the application.
