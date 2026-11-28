<script lang="ts">
	import { resolve } from '$app/paths';
	import ActivityGrids from '#lib/components/dashboard/ActivityGrids.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import type { ActivityDay, Counts } from '#lib/contracts/activity.js';
	import { ACTIVITY_PERIODS, PERIOD_LABELS, daysInLayout } from '#lib/core/analytics/activity.js';
	import { describeCounts, formatLongDate, plural } from '#lib/core/analytics/labels.js';
	import { accuracy, formatPercent } from '#lib/core/analytics/stats.js';
	import { presetsFor } from '#lib/core/exercises/presets.js';
	import { listExercises } from '#lib/core/exercises/registry.js';
	import type { Category } from '#lib/core/exercises/types.js';
	import { formatDateTime, formatDuration, type LocalDate } from '#lib/core/time/zoned.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const activity = $derived(data.activity);
	const totals = $derived(activity.totals);
	const periodLabel = $derived(PERIOD_LABELS[activity.layout.period]);
	const firstRun = $derived(activity.lifetimeAttempts === 0 && data.activeSessions.length === 0);

	const categoryLabels: Record<Category, string> = {
		interval: 'Intervals',
		scale: 'Scales',
		chord: 'Chords'
	};
	const categories = Object.keys(categoryLabels) as Category[];
	const empty: Counts = { attempts: 0, correct: 0 };

	function summaryOf(counts: Counts): string {
		return describeCounts(counts).replace('No answers', 'No answers in this period');
	}

	const grids = $derived([
		{
			key: 'overall',
			label: 'Overall',
			summary: summaryOf(totals.overall),
			countsOf: (day: ActivityDay | undefined) => day?.overall ?? empty
		},
		...categories.map((category) => ({
			key: category,
			label: categoryLabels[category],
			summary: summaryOf(totals.byCategory[category]),
			countsOf: (day: ActivityDay | undefined) => day?.byCategory[category] ?? empty
		}))
	]);

	// The selected date follows today; it is clamped into the period when the period changes.
	let picked = $state<LocalDate | null>(null);
	const selected = $derived.by(() => {
		const { start, end } = activity.layout;
		if (picked === null || picked > end) return end;
		return picked < start ? start : picked;
	});
	const day = $derived(activity.days[selected]);

	const quickStart = listExercises().map((exercise) => ({
		exercise,
		preset: presetsFor(exercise.id)[0]
	}));

	const statusLabels = {
		active: 'In progress',
		completed: 'Completed',
		incomplete: 'Incomplete',
		abandoned: 'Abandoned'
	} as const;
</script>

<PageHeader title="Overview" description="Train your ear. Measure your progress." />

{#if data.activeSessions.length > 0}
	<section
		aria-labelledby="resume-heading"
		class="mb-6 rounded-lg border border-accent bg-accent-soft p-4"
		data-testid="resume"
	>
		<h2 id="resume-heading" class="font-semibold">Session in progress</h2>
		<ul class="mt-2 space-y-2">
			{#each data.activeSessions as session (session.id)}
				<li class="flex flex-wrap items-center justify-between gap-3">
					<span>
						{session.exerciseName}
						<span class="text-sm text-muted">
							· {session.answeredCount}{session.questionCount === null
								? ''
								: ` / ${session.questionCount}`} answered · started {formatDateTime(
								session.startedAt,
								activity.timezone
							)}
						</span>
					</span>
					<a href={resolve('/sessions/[id]', { id: session.id })} class="btn btn-primary">Resume</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if firstRun}
	<section
		class="mb-6 rounded-lg border border-border bg-surface p-5"
		aria-labelledby="welcome-heading"
		data-testid="first-run"
	>
		<h2 id="welcome-heading" class="text-lg font-semibold">Start your first session</h2>
		<p class="mt-1 text-muted">
			Every answer you give is saved and appears in the grids below. Pick an exercise to begin.
		</p>
		<a href={resolve('/train')} class="btn btn-primary mt-3">Start training</a>
	</section>
{/if}

<section aria-labelledby="kpi-heading">
	<h2 id="kpi-heading" class="sr-only">Summary</h2>
	<dl class="grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="kpis">
		<div class="rounded-lg border border-border bg-surface p-3">
			<dt class="text-xs text-muted">Questions answered</dt>
			<dd class="font-mono text-2xl" data-testid="kpi-attempts">
				{totals.overall.attempts.toLocaleString('en-GB')}
			</dd>
			<dd class="text-xs text-muted">{periodLabel}</dd>
		</div>
		<div class="rounded-lg border border-border bg-surface p-3">
			<dt class="text-xs text-muted">Accuracy</dt>
			<dd class="font-mono text-2xl" data-testid="kpi-accuracy">
				{formatPercent(accuracy(totals.overall.correct, totals.overall.attempts), 1)}
			</dd>
			<dd class="text-xs text-muted">
				{totals.overall.attempts > 0
					? `${totals.overall.correct.toLocaleString('en-GB')} of ${plural(totals.overall.attempts, 'answer')}`
					: periodLabel}
			</dd>
		</div>
		<div class="rounded-lg border border-border bg-surface p-3">
			<dt class="text-xs text-muted">Active days</dt>
			<dd class="font-mono text-2xl" data-testid="kpi-active-days">{totals.activeDays}</dd>
			<dd class="text-xs text-muted">of {daysInLayout(activity.layout)} days · {periodLabel}</dd>
		</div>
		<div class="rounded-lg border border-border bg-surface p-3">
			<dt class="text-xs text-muted">Current streak</dt>
			<dd class="font-mono text-2xl" data-testid="kpi-streak">
				{plural(activity.streaks.current, 'day')}
			</dd>
			<dd class="text-xs text-muted" data-testid="kpi-longest-streak">
				Longest ever: {plural(activity.streaks.longest, 'day')}
			</dd>
		</div>
		<div class="col-span-2 rounded-lg border border-border bg-surface p-3 sm:col-span-1">
			<dt class="text-xs text-muted">Practice time</dt>
			<dd class="font-mono text-2xl" data-testid="kpi-practice">
				{formatDuration(totals.practiceMs)}
			</dd>
			<dd class="text-xs text-muted">
				{totals.sessions === 0
					? periodLabel
					: `Measured for ${totals.measuredSessions} of ${plural(totals.sessions, 'session')}`}
			</dd>
		</div>
	</dl>
</section>

<section aria-labelledby="activity-heading" class="mt-8">
	<div class="mb-3 flex flex-wrap items-center justify-between gap-2">
		<h2 id="activity-heading" class="text-lg font-semibold">Training activity</h2>
		<nav aria-label="Activity period" class="flex gap-1">
			{#each ACTIVITY_PERIODS as period (period)}
				<!-- The path is resolved; only a query string is appended. -->
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a
					href={`${resolve('/')}?period=${period}`}
					class={[
						'rounded-md px-2.5 py-1 text-sm no-underline',
						period === activity.layout.period
							? 'bg-accent-soft font-semibold text-fg'
							: 'text-muted hover:bg-surface-muted hover:text-fg'
					]}
					aria-current={period === activity.layout.period ? 'page' : undefined}
					data-sveltekit-noscroll
				>
					{PERIOD_LABELS[period]}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/each}
		</nav>
	</div>

	<div class="rounded-lg border border-border bg-surface p-3 sm:p-4">
		<ActivityGrids
			layout={activity.layout}
			days={activity.days}
			{grids}
			{selected}
			onselect={(date: LocalDate) => (picked = date)}
		/>
		<p class="mt-1 text-xs text-muted">
			Each square is a day in {activity.timezone}; weeks start on Monday. Days after today are left
			blank.
		</p>
	</div>

	<section
		aria-labelledby="day-heading"
		class="mt-3 rounded-lg border border-border bg-surface p-4"
		data-testid="day-details"
		data-date={selected}
	>
		<h3 id="day-heading" class="font-semibold">{formatLongDate(selected)}</h3>
		<dl class="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
			<div class="flex justify-between gap-3">
				<dt class="text-muted">All exercises</dt>
				<dd data-testid="day-overall">{describeCounts(day?.overall ?? empty)}</dd>
			</div>
			{#each categories as category (category)}
				<div class="flex justify-between gap-3">
					<dt class="text-muted">{categoryLabels[category]}</dt>
					<dd data-testid={`day-${category}`}>
						{describeCounts(day?.byCategory[category] ?? empty)}
					</dd>
				</div>
			{/each}
			<div class="flex justify-between gap-3">
				<dt class="text-muted">Practice time</dt>
				<dd data-testid="day-practice">
					{day?.practiceMs == null ? 'Not measured' : formatDuration(day.practiceMs)}
				</dd>
			</div>
			<div class="flex justify-between gap-3">
				<dt class="text-muted">Sessions started</dt>
				<dd data-testid="day-sessions">{day?.sessions ?? 0}</dd>
			</div>
		</dl>
		{#if (day?.sessions ?? 0) > 0}
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				class="mt-3 inline-block text-sm"
				href={`${resolve('/history')}?from=${selected}&to=${selected}`}
				data-testid="day-history-link"
			>
				View the sessions started on this day
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}
	</section>
</section>

<div class="mt-8 grid gap-6 md:grid-cols-2">
	<section aria-labelledby="quick-start-heading">
		<h2 id="quick-start-heading" class="text-lg font-semibold">Quick start</h2>
		<ul class="mt-3 space-y-2">
			{#each quickStart as { exercise, preset } (exercise.id)}
				<li
					class="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3"
				>
					<span>
						<span class="font-medium">{exercise.name}</span>
						<span class="block text-xs text-muted">{preset.name}</span>
					</span>
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a
						class="btn btn-secondary"
						href={`${resolve('/train/[exercise]', { exercise: exercise.id })}?preset=${preset.id}`}
						aria-label={`Start ${exercise.name}: ${preset.name}`}
					>
						Start
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</li>
			{/each}
		</ul>
		<a class="mt-2 inline-block text-sm" href={resolve('/train')}>All presets and custom setup</a>
	</section>

	<section aria-labelledby="recent-heading">
		<h2 id="recent-heading" class="text-lg font-semibold">Recent sessions</h2>
		{#if data.recent.length === 0}
			<p class="mt-3 text-sm text-muted">No sessions yet.</p>
		{:else}
			<ul class="mt-3 space-y-2" data-testid="recent-sessions">
				{#each data.recent as item (item.id)}
					<li
						class="rounded-lg border border-border bg-surface p-3 text-sm"
						data-session-id={item.id}
					>
						<a class="font-medium" href={resolve('/sessions/[id]', { id: item.id })}>
							{item.exerciseName} · {formatDateTime(item.startedAt, activity.timezone)}
						</a>
						<p class="text-xs text-muted">
							{statusLabels[item.status]} · {item.answeredCount}{item.questionCount === null
								? ''
								: ` / ${item.questionCount}`} answered · {formatPercent(item.accuracy)}
						</p>
					</li>
				{/each}
			</ul>
			<a class="mt-2 inline-block text-sm" href={resolve('/history')}>All sessions</a>
		{/if}
	</section>
</div>
