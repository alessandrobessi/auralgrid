# Architecture decision records

Each record captures one significant decision, its context, and its consequences. Records are
immutable once accepted; a changed decision gets a new record that supersedes the old one.

| ADR                                                     | Title                                                                 | Status   |
| ------------------------------------------------------- | --------------------------------------------------------------------- | -------- |
| [0001](0001-single-user-private-deployment.md)          | Single-user, private self-hosted deployment                           | Accepted |
| [0002](0002-sqlite-persistence.md)                      | SQLite persistence with Drizzle migrations                            | Accepted |
| [0003](0003-server-side-question-generation.md)         | Server-side question generation and scoring                           | Accepted |
| [0004](0004-browser-only-audio-engine.md)               | Browser-only audio engine behind an interface                         | Accepted |
| [0005](0005-toolchain-and-runtime.md)                   | Toolchain, runtime, and project conventions                           | Accepted |
| [0006](0006-audio-engine-lifecycle-and-cancellation.md) | Audio engine lifecycle and cancellation                               | Accepted |
| [0007](0007-database-driver-migrations-and-startup.md)  | Database driver, migrations, and startup                              | Accepted |
| [0008](0008-training-workflow-implementation.md)        | Training workflow implementation decisions                            | Accepted |
| [0009](0009-persistence-hardening-time-and-settings.md) | Persistence hardening, time, history, settings                        | Accepted |
| [0010](0010-activity-grids-and-dashboard.md)            | Activity grids and dashboard                                          | Accepted |
| [0011](0011-descriptive-statistics.md)                  | Descriptive statistics                                                | Accepted |
| [0012](0012-assessments-and-export.md)                  | Comparable assessments and data export                                | Accepted |
| [0013](0013-adaptive-training.md)                       | Adaptive training and recommendations                                 | Accepted |
| [0014](0014-mastery-grades-and-arpeggios.md)            | Mastery states, internal grades, and chord arpeggios                  | Accepted |
| [0015](0015-audio-quality-accessibility-performance.md) | Audio quality checks, accessibility checks, and performance benchmark | Accepted |
| [0016](0016-deployment-backup-and-release.md)           | Deployment, backup and restore, and release candidate                 | Accepted |
| [0017](0017-chord-progressions.md)                      | Chord progression recognition (scope revision)                        | Accepted |

Template: Context → Decision → Consequences, with a date and status.
