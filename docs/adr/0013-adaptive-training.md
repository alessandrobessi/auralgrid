# ADR 0013 — Adaptive training and recommendations

- Status: Accepted
- Date: 2026-11-28
- Roadmap references: §10.1, §10.2, §9.2 item 8, M09 (AG-037–AG-040)

## Context

M09 chooses practice targets from the user's own history, and explains the choice. The roadmap
asks for a deterministic, explainable baseline (no machine learning, no external AI): Beta(1,1)
estimates per comparable skill context, a weighted scheduler with exploration, and a daily
recommendation. It leaves open three things: how contexts are keyed, where estimates are stored,
and how explanations reach the UI without revealing answers.

## Decision

- **Skill context** = category + configured playback setting + instrument + the exact answer pool,
  sorted (`interval|ascending|synth|M3+P4+P5+P8+m3`).
  - A 2-option and a 12-option practice never share an estimate.
  - Skill keys are versioned: `v1:<context>:<target>`.
  - Practice and adaptive sessions share contexts. Assessments never contribute to them; they keep
    their own trend (ADR 0012).
- **Estimates** (`src/lib/core/adaptive/skills.ts`, model `beta-1-1@1`):
  - Each target gets the posterior mean `(1 + C) / (2 + C + F)` and its standard deviation, from
    attempts in a trailing **90-day** window.
  - Pool targets without attempts get the prior (0.5, maximal uncertainty).
  - Estimates are computed on demand from attempts, the source of truth. No `skill_states` cache
    table is added: a context query reads a few thousand rows at most. A cache can be added later
    without changing results.
- **Scheduler** (`adaptive-1`; the defaults are versioned constants):
  - Below 3 answers per pool target on average, it uses balanced blocks (the practice scheduler):
    no diagnosis from a handful of answers.
  - Otherwise 25% of picks are uniform. The rest are weighted by
    `max(0.05, 1 − mean) + 1/√(n + 1)` over the pool targets.
  - A target is never picked a third time in a row when another is eligible.
  - The RNG is injected, so the distribution is tested on 40 000 seeded draws.
  - Each pick records its reason in `questions.selection_json` (migration `0003`):
    - `balanced`, `exploration`, `weakness`, or `uncertainty`;
    - the target's estimate and sample count;
    - the scheduler version.
  - The reason names the target, so it is returned **only with the answer result** ("Why this
    question: …").
  - Assessments keep their fixed blueprint; practice keeps balanced blocks.
- **Adaptive sessions use the ordinary API.** A client creates a session with `mode: 'adaptive'`.
  - The server records `config.adaptive` (scheduler version, model version, exploration rate,
    window). The strict request schema refuses client-supplied `adaptive` settings.
  - Answers, replays, timing, resume, history, and statistics work as for practice. The mode is
    shown in history, statistics filters, and the training title.
- **Recommendation** (`recommend-1`), computed from all contexts in the window, in this order:
  1. **Confusion:** a target answered as one specific other answer at least 5 times and in at
     least 20% of its answers, with at least 10 answers. It leads to an adaptive session with just
     those two answers.
  2. **Low accuracy:** the lowest estimate below 80% with at least 10 answers. It leads to an
     adaptive session in that context.
  3. **Exploration:** `no-data`, `insufficient` (no structure has 10 answers yet), or
     `no-weakness`. It leads to balanced adaptive practice, described plainly as such.

  Every text names the counts and sample sizes behind it. The recommendation appears on the
  dashboard and on Train. Statistics shows skill estimates per context for the selected category.

## Consequences

- Estimates are not ability ratings: they assume comparable items and ignore guessing and
  forgetting. The UI calls them "estimates" and shows answer counts and uncertainty.
- Changing a threshold or weight means a new scheduler or recommender version. Stored sessions keep
  the version they were run with.
- Mastery thresholds and progression (M10) build on these estimates.
