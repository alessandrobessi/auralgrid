# ADR 0011 — Descriptive statistics

- Status: Accepted
- Date: 2026-11-28
- Roadmap references: §9.1, §9.2, §9.4, M07 (AG-029–AG-032)

## Context

M07 adds the Statistics page. The roadmap defines the metrics. This ADR records the choices it
leaves open:

- where the calculations live;
- how filters map to the stored data;
- how charts are drawn without adding a dependency;
- what the confusion matrix treats as "unobserved" rather than zero;
- how uncertainty is shown.

## Decision

- **Pure calculations.** `src/lib/core/analytics/statistics.ts` holds the metric functions:
  summary, Wilson interval, time series, skill breakdown and sorting, and the confusion matrix.
  - The service (`src/lib/server/services/statistics.ts`) only selects the attempts in the local
    date range and applies the filters.
  - All reads run in one transaction, so every number on the page comes from the same snapshot.
  - Hand-calculated fixtures test the pure module. Integration tests use a temporary database and
    cross-check the matrix against an independent SQL count.
- **Metrics.** Every metric uses committed, scored attempts only.
  - Accuracy is always pooled (total correct / total answers). Percentages are never averaged.
    `meanOfGroupAccuracies` exists only so tests can show the difference.
  - Every ratio carries its numerator and denominator, and is `null` when the denominator is zero.
  - The median response time ignores null times and reports its sample count.
- **Filters.**
  - **Period:** 7, 30, 90, or 365 days, or all time. Each ends today and uses local days of the
    profile timezone. All time starts at the first recorded answer.
  - **Other filters:** category, mode, configuration (the versioned preset ID stored in the
    session snapshot, or "custom"), and configured playback.
  - The menus list only values that occur in the data, with their answer counts. Instrument,
    protocol, and structure filters are omitted until the data can vary on them (single synth, no
    assessments yet).
  - Filters live in the URL, so a view can be bookmarked, and the form works without JavaScript.
- **Time series.**
  - Ranges up to 90 days use daily buckets; longer ranges use Monday-first weeks, clipped to the
    range.
  - Empty buckets are gaps: no bar, no point, and lines break. Volume shows an explicit 0 in the
    table view.
  - The 7-day rolling accuracy sums the trailing 7 days inside the range and is drawn only for
    daily buckets, because a week is itself a 7-day aggregate.
- **Charts are hand-written SVG** (`TimeChart.svelte`), so no charting library is added.
  - There is one y axis from 0. Single series use the accent colour. The two-series accuracy chart
    has a legend and uses two mark shapes (points and a line).
  - Hover, tap, and the keyboard show a tooltip. The chart is a `slider` over its buckets, so
    screen readers announce each value. Every chart has a table view.
- **Confusion matrix.**
  - A matrix is shown only for one category, so interval, scale, and chord IDs are never mixed.
  - Rows are the correct answers and columns the chosen ones. The default view is row percentages;
    a toggle switches to counts. Row totals are shown.
  - _Exposure_ is the number of questions with that target that offered that answer. A cell with
    zero exposure is unobserved (·), unlike a genuine 0.
  - Structures that were offered but never asked get an empty row, never divided by zero.
  - A warning appears when the data comes from more than one answer-option set.
- **Skills.**
  - Each structure shows its answer count, accuracy, a 95% Wilson interval, median time with
    sample count, and replays per answer.
  - Structures with fewer than 10 answers are labelled "low data". Weakest/strongest sorting lists
    them last, so a single wrong answer never heads the list.
  - A note says the interval is an approximate guide: one person's answers are not independent.

## Consequences

- The page reads every attempt in the selected range on each load. Reading a year of daily
  practice takes milliseconds. Pre-aggregation can come later without changing the DTO.
- New filters (instrument, protocol) are added when assessments (M08) or new instruments make them
  meaningful.
- Practice and future adaptive accuracy are not comparable measures of progress. The assessment
  trend (M08) will be shown separately.
