<script lang="ts">
	import { resolve } from '$app/paths';
	import RecommendationCard from '#lib/components/adaptive/RecommendationCard.svelte';
	import AssessmentCards from '#lib/components/assessments/AssessmentCards.svelte';
	import ActivityGrids from '#lib/components/dashboard/ActivityGrids.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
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
		chord: 'Chords',
		progression: 'Progressions'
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
	const todayCounts = $derived(activity.days[activity.today]?.overall ?? empty);

	const kpis = $derived([
		{
			id: 'attempts',
			icon: 'answers' as const,
			label: 'Questions answered',
			value: totals.overall.attempts.toLocaleString('en-GB'),
			note: periodLabel
		},
		{
			id: 'accuracy',
			icon: 'target' as const,
			label: 'Accuracy',
			value: formatPercent(accuracy(totals.overall.correct, totals.overall.attempts), 1),
			note:
				totals.overall.attempts > 0
					? `${totals.overall.correct.toLocaleString('en-GB')} of ${plural(totals.overall.attempts, 'answer')}`
					: periodLabel
		},
		{
			id: 'active-days',
			icon: 'calendar' as const,
			label: 'Active days',
			value: String(totals.activeDays),
			note: `of ${daysInLayout(activity.layout)} days · ${periodLabel}`
		},
		{
			id: 'streak',
			icon: 'flame' as const,
			label: 'Current streak',
			value: plural(activity.streaks.current, 'day'),
			note: `Longest ever: ${plural(activity.streaks.longest, 'day')}`,
			noteId: 'kpi-longest-streak'
		},
		{
			id: 'practice',
			icon: 'clock' as const,
			label: 'Practice time',
			value: formatDuration(totals.practiceMs),
			note:
				totals.sessions === 0
					? periodLabel
					: `Measured for ${totals.measuredSessions} of ${plural(totals.sessions, 'session')}`,
			wide: true
		}
	] satisfies {
		id: string;
		icon: 'answers' | 'target' | 'calendar' | 'flame' | 'clock';
		label: string;
		value: string;
		note: string;
		noteId?: string;
		wide?: boolean;
	}[]);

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

<svelte:head>
	<title>Overview · AuralGrid</title>
</svelte:head>

<h1 class="sr-only">Overview</h1>

<section
	class="hero mb-6 p-5 sm:p-7"
	aria-labelledby="today-heading"
	data-testid={firstRun ? 'first-run' : 'today'}
>
	<p class="eyebrow">{formatLongDate(activity.today)}</p>
	<div class="mt-1 flex flex-wrap items-end justify-between gap-4">
		<div>
			<h2 id="today-heading" class="text-2xl font-bold tracking-tight sm:text-3xl">
				{#if firstRun}
					Start your first session
				{:else if todayCounts.attempts > 0}
					{plural(todayCounts.attempts, 'answer')} today
				{:else}
					Ready for today’s practice?
				{/if}
			</h2>
			<p class="mt-1 max-w-xl text-muted">
				{#if firstRun}
					Every answer you give is saved and appears in the grids below. Pick an exercise to begin.
				{:else if activity.streaks.current > 0}
					You are on a {activity.streaks.current}-day streak{todayCounts.attempts === 0
						? ' — practise today to keep it going'
						: ''}. Longest ever: {plural(activity.streaks.longest, 'day')}.
				{:else}
					A few minutes a day builds a streak. Longest ever: {plural(
						activity.streaks.longest,
						'day'
					)}.
				{/if}
			</p>
		</div>
		<div class="flex flex-wrap gap-2">
			<a href={resolve('/train')} class="btn btn-primary">
				<Icon name="play" />
				Start training
			</a>
			{#if !firstRun}
				<a href={resolve('/statistics')} class="btn btn-secondary">
					<Icon name="chart" />
					Statistics
				</a>
				<a href={resolve('/progress')} class="btn btn-secondary">
					<Icon name="trophy" />
					Progress
				</a>
			{/if}
		</div>
	</div>

	{#if data.activeSessions.length > 0}
		<div
			class="mt-5 rounded-xl border border-border bg-surface/80 p-3"
			aria-labelledby="resume-heading"
			role="group"
			data-testid="resume"
		>
			<h3 id="resume-heading" class="text-sm font-semibold">In progress</h3>
			<ul class="mt-2 space-y-2">
				{#each data.activeSessions as session (session.id)}
					<li class="flex flex-wrap items-center justify-between gap-3">
						<span>
							{session.mode === 'assessment'
								? `Assessment · ${session.exerciseName}`
								: session.exerciseName}
							<span class="text-sm text-muted">
								· {session.answeredCount}{session.questionCount === null
									? ''
									: ` / ${session.questionCount}`} answered · started {formatDateTime(
									session.startedAt,
									activity.timezone
								)}
							</span>
						</span>
						<a href={resolve('/sessions/[id]', { id: session.id })} class="btn btn-primary">
							Resume
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</section>

<div class="mb-6">
	<RecommendationCard recommendation={data.recommendation} />
</div>

<section aria-labelledby="kpi-heading">
	<h2 id="kpi-heading" class="sr-only">Summary</h2>
	<dl class="grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="kpis">
		{#each kpis as kpi (kpi.id)}
			<div class={['card flex flex-col gap-1 p-4', kpi.wide && 'col-span-2 sm:col-span-1']}>
				<dt class="flex items-center gap-2 text-xs font-medium text-muted">
					<span class="icon-chip size-7!"><Icon name={kpi.icon} /></span>
					{kpi.label}
				</dt>
				<dd
					class="mt-1 font-mono text-2xl font-semibold tracking-tight"
					data-testid={`kpi-${kpi.id}`}
				>
					{kpi.value}
				</dd>
				<dd class="text-xs text-muted" data-testid={kpi.noteId}>{kpi.note}</dd>
			</div>
		{/each}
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
						'rounded-full px-3 py-1 text-sm no-underline',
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

	<!-- Short periods: day details beside the grids on wide screens; the year view needs the width. -->
	<div
		class={[
			'grid gap-3',
			activity.layout.period !== '1y' && 'lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start'
		]}
	>
		<div class="card min-w-0 p-3 sm:p-4">
			<ActivityGrids
				layout={activity.layout}
				days={activity.days}
				{grids}
				{selected}
				onselect={(date: LocalDate) => (picked = date)}
			/>
			<p class="mt-1 text-xs text-muted">
				Each square is a day in {activity.timezone}; weeks start on Monday. Days after today are
				left blank.
			</p>
		</div>

		<section
			aria-labelledby="day-heading"
			class={['card p-4', activity.layout.period !== '1y' && 'lg:sticky lg:top-20']}
			data-testid="day-details"
			data-date={selected}
		>
			<h3 id="day-heading" class="font-semibold">{formatLongDate(selected)}</h3>
			<dl
				class={[
					'mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2',
					activity.layout.period !== '1y' && 'lg:grid-cols-1'
				]}
			>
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
	</div>
</section>

<div class="mt-8 grid gap-6 md:grid-cols-2">
	<section aria-labelledby="quick-start-heading">
		<h2 id="quick-start-heading" class="text-lg font-semibold">Quick start</h2>
		<ul class="mt-3 space-y-2">
			{#each quickStart as { exercise, preset } (exercise.id)}
				<li class="card flex items-center justify-between gap-3 p-3">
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
					<li class="card p-3 text-sm" data-session-id={item.id}>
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

<section aria-labelledby="weekly-heading" class="mt-8" data-testid="weekly-assessments">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<h2 id="weekly-heading" class="text-lg font-semibold">Weekly assessment</h2>
		<a class="text-sm" href={resolve('/statistics')}>Assessment trends</a>
	</div>
	<div class="mt-3">
		<AssessmentCards protocols={data.assessments.protocols} compact />
	</div>
</section>
