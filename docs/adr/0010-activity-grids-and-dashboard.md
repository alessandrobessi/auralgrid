# ADR 0010 — Activity grids and dashboard

- Status: Accepted
- Date: 2026-11-28
- Roadmap references: §8.2, §9.1, M06 (AG-025–AG-028)

## Context

The dashboard is the product's main loop: a GitHub-style activity grid per exercise category plus
summary numbers. The roadmap fixes the buckets, Monday-first weeks, and the default 12-week view,
but leaves open how a "period" maps to grid columns, which timestamp dates an attempt, how local
days are computed without timezone support in SQLite, and how browser tests can check exact
counts while every other test writes to the shared e2e database.

## Decision

- **Periods are week columns.** A period of N weeks is the N calendar-week columns ending with the
  current week: 4, 12 (default), or 53 (year). The first day is always a Monday. Days after today
  in the current week are **out of range** and rendered blank, never as zero. The overall and
  category grids are rendered from one `GridLayout`, so they share identical dates.
- **Buckets** are fixed for every category: 0, 1–9, 10–29, 30–59, 60+ scored attempts. A visible
  legend lists the ranges. Intensity never encodes accuracy.
- **Dating.** An attempt belongs to the local date of `attempts.answered_at` in the profile
  timezone. Practice time and "sessions started" belong to the local date of
  `sessions.started_at`, because a session's active time is stored as one total. The day details
  say "sessions started on this day" and link to History filtered to that date, which uses the
  same rule.
- **Local days in SQL.** SQLite has no IANA timezones. The service selects the rows in the
  half-open UTC range of the period, ordered by time, and groups them in one sweep
  (`groupByLocalDate`). That costs one `Intl` call per distinct date, not per row, and handles DST
  days and missing midnights through `startOfLocalDay` (ADR 0009).
- **KPIs.** The questions, accuracy, active days, and practice time KPIs use the selected period
  and say so. Accuracy shows its sample count and is `—` with no attempts. Streaks are lifetime
  values: the current streak follows roadmap §9.1 and ends today, or yesterday if today has no
  activity yet. Practice time shows its coverage ("measured for X of Y sessions"). Recommended
  practice is not shown until adaptation exists (M09).
- **Accessibility.** Each grid is a `<table>` with row and column headers. Each in-range day is a
  button whose label gives the category, the full date, and the counts, and it also has a hover
  `title`. A grid is one tab stop, with a roving tabindex: the arrow keys move by day or week, and
  Home/End jump to the period's first day and to today. Focusing, clicking, or tapping a cell
  selects that date in every grid and fills a details panel, so no data depends on colour.
  Visually hidden labels sit inside a positioned scroll container, so the year view scrolls
  inside the card and never widens the page.
- **Exact-count browser tests.** `tests/e2e/dashboard.e2e.ts` starts its own production server on
  port 4183 with a brand-new database in a temporary directory. It runs once, in desktop
  Chromium, in serial mode. It also restarts that server to check persistence (AG-028). The build
  comes from the main Playwright web server.

## Consequences

- Every dashboard load reads the period's attempts and all lifetime attempt timestamps (for the
  longest streak). This is a few milliseconds for tens of thousands of attempts. If it ever
  matters, a cached per-day aggregate table can replace the sweep without changing the DTO.
- A session that spans local midnight puts its answers on both days and its practice time on the
  start day.
- Changing the profile timezone re-dates all history immediately, because dates are derived and
  never stored.
