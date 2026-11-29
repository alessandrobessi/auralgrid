<script lang="ts">
	import { resolve } from '$app/paths';
	import TimeChart from '#lib/components/statistics/TimeChart.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { formatDayMonth, plural } from '#lib/core/analytics/labels.js';
	import { formatPercent } from '#lib/core/analytics/stats.js';
	import { SKILL_SORTS, type Ratio, type SkillSort } from '#lib/core/analytics/statistics.js';
	import { SKILL_MODEL } from '#lib/core/adaptive/skills.js';
	import { structureLabel } from '#lib/core/exercises/describe.js';
	import { listExercises } from '#lib/core/exercises/registry.js';
	import { CATEGORIES, type Category } from '#lib/core/exercises/types.js';
	import { RANGE_LABELS, STATISTICS_RANGES } from '#lib/contracts/statistics.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const stats = $derived(data.statistics);
	const filters = $derived(stats.filters);
	const summary = $derived(stats.summary);
	const hasData = $derived(summary.attempts > 0);
	const narrowed = $derived(
		Boolean(filters.category || filters.mode || filters.configuration || filters.playback)
	);
	const scopeText = $derived(
		`${RANGE_LABELS[filters.range]} (${formatDayMonth(stats.from)} – ${formatDayMonth(stats.to)})`
	);

	const categoryLabels: Record<Category, string> = {
		interval: 'Intervals',
		scale: 'Scales',
		chord: 'Chords',
		progression: 'Progressions'
	};
	const sortLabels: Record<SkillSort, string> = {
		weakest: 'Weakest first',
		strongest: 'Strongest first',
		'most-practiced': 'Most practised'
	};

	/** Query string for this page with some parameters replaced (`null` removes one). */
	function query(overrides: Record<string, string | null>): string {
		const current: Record<string, string | undefined> = {
			range: filters.range,
			category: filters.category,
			mode: filters.mode,
			configuration: filters.configuration,
			playback: filters.playback,
			sort: stats.sort === 'weakest' ? undefined : stats.sort,
			matrix: data.matrixView === 'rows' ? undefined : data.matrixView
		};
		const entries = Object.entries({ ...current, ...overrides }).filter(
			(entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== ''
		);
		return entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
	}
	const href = (overrides: Record<string, string | null>) =>
		`${resolve('/statistics')}?${query(overrides)}`;

	const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
	const ratioText = (r: Ratio, digits = 0) =>
		r.value === null ? '—' : `${formatPercent(r.value, digits)}`;

	const bucketLabels = $derived(
		stats.series.map((b) =>
			b.start === b.end
				? formatDayMonth(b.start)
				: `${formatDayMonth(b.start)}–${formatDayMonth(b.end)}`
		)
	);
	const axisLabels = $derived(stats.series.map((b) => formatDayMonth(b.start)));
	const unit = $derived(stats.granularity === 'day' ? 'day' : 'week');

	const label = (category: Category, id: string) => structureLabel(category, id);
	const playbackName = (id: string) =>
		listExercises()
			.flatMap((exercise) => exercise.playbackModes)
			.find((mode) => mode.id === id)?.label ?? id;
	const matrix = $derived(stats.confusion);
	const matrixCategory = $derived(filters.category);
</script>

<PageHeader
	title="Statistics"
	description="Accuracy, response time, mistakes, and skill development over time."
/>

<form method="GET" class="card flex flex-wrap items-end gap-3 p-3">
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-muted">Period</span>
		<select name="range" value={filters.range}>
			{#each STATISTICS_RANGES as range (range)}
				<option value={range}>{RANGE_LABELS[range]}</option>
			{/each}
		</select>
	</label>
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-muted">Category</span>
		<select name="category" value={filters.category ?? ''}>
			<option value="">All</option>
			{#each CATEGORIES as category (category)}
				<option value={category}>{categoryLabels[category]}</option>
			{/each}
		</select>
	</label>
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-muted">Mode</span>
		<select name="mode" value={filters.mode ?? ''}>
			<option value="">All</option>
			{#each stats.options.modes as option (option.id)}
				<option value={option.id}>{option.label}</option>
			{/each}
		</select>
	</label>
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-muted">Configuration</span>
		<select name="configuration" value={filters.configuration ?? ''}>
			<option value="">All</option>
			{#each stats.options.configurations as option (option.id)}
				<option value={option.id}>{option.label}</option>
			{/each}
			{#if filters.configuration && !stats.options.configurations.some((o) => o.id === filters.configuration)}
				<option value={filters.configuration}>{filters.configuration} (no answers)</option>
			{/if}
		</select>
	</label>
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-muted">Playback</span>
		<select name="playback" value={filters.playback ?? ''}>
			<option value="">All</option>
			{#each stats.options.playbacks as option (option.id)}
				<option value={option.id}>{option.label}</option>
			{/each}
			{#if filters.playback && !stats.options.playbacks.some((o) => o.id === filters.playback)}
				<option value={filters.playback}>{filters.playback} (no answers)</option>
			{/if}
		</select>
	</label>
	{#if stats.sort !== 'weakest'}<input type="hidden" name="sort" value={stats.sort} />{/if}
	{#if data.matrixView !== 'rows'}<input type="hidden" name="matrix" value={data.matrixView} />{/if}
	<button type="submit" class="btn btn-primary">Apply filters</button>
	{#if narrowed || filters.range !== '30d'}
		<a href={resolve('/statistics')} class="btn btn-secondary">Clear</a>
	{/if}
</form>
<p class="mt-2 text-xs text-muted" data-testid="statistics-scope">
	{scopeText} · days in {stats.timezone} · scored answers only. Every chart and table below uses these
	filters.
</p>

{#if !hasData}
	<div class="card mt-6 p-6 text-center" data-testid="statistics-empty">
		{#if narrowed}
			<p>No answers match these filters in this period.</p>
			<p class="mt-1 text-sm text-muted">Widen the period or clear a filter.</p>
		{:else}
			<p>No answers in this period yet.</p>
			<a href={resolve('/train')} class="btn btn-primary mt-3">Start training</a>
		{/if}
	</div>
{:else}
	<section aria-labelledby="summary-heading" class="mt-6">
		<h2 id="summary-heading" class="sr-only">Summary</h2>
		<dl class="grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="statistics-summary">
			<div class="card p-3">
				<dt class="text-xs text-muted">Answers</dt>
				<dd class="font-mono text-2xl" data-testid="stat-attempts">
					{summary.attempts.toLocaleString('en-GB')}
				</dd>
			</div>
			<div class="card p-3">
				<dt class="text-xs text-muted">Accuracy</dt>
				<dd class="font-mono text-2xl" data-testid="stat-accuracy">
					{formatPercent(summary.accuracy, 1)}
				</dd>
				<dd class="text-xs text-muted">
					{summary.correct} of {plural(summary.attempts, 'answer')}
				</dd>
			</div>
			<div class="card p-3">
				<dt class="text-xs text-muted">Median response time</dt>
				<dd class="font-mono text-2xl" data-testid="stat-median">
					{summary.medianResponseMs === null ? '—' : seconds(summary.medianResponseMs)}
				</dd>
				<dd class="text-xs text-muted">{plural(summary.responseSamples, 'timed answer')}</dd>
			</div>
			<div class="card p-3">
				<dt class="text-xs text-muted">Replays per answer</dt>
				<dd class="font-mono text-2xl" data-testid="stat-replays">
					{summary.meanReplays.value === null ? '—' : summary.meanReplays.value.toFixed(2)}
				</dd>
				<dd class="text-xs text-muted">
					{plural(summary.meanReplays.numerator, 'replay')} in total
				</dd>
			</div>
			<div class="card col-span-2 p-3 sm:col-span-1">
				<dt class="text-xs text-muted">Accuracy without replay</dt>
				<dd class="font-mono text-2xl" data-testid="stat-no-replay">
					{ratioText(summary.noReplayAccuracy, 1)}
				</dd>
				<dd class="text-xs text-muted">
					{summary.noReplayAccuracy.numerator} of {plural(
						summary.noReplayAccuracy.denominator,
						'answer'
					)}
				</dd>
			</div>
		</dl>
	</section>

	<section aria-labelledby="trends-heading" class="mt-8">
		<h2 id="trends-heading" class="text-lg font-semibold">Trends</h2>
		<p class="text-xs text-muted">
			One {unit} per {stats.granularity === 'day'
				? 'bar or point'
				: 'bar or point (weeks start on Monday)'}. Periods without answers are gaps, not zeros.
		</p>
		<div class="mt-3 grid gap-6 lg:grid-cols-2">
			<div class="card min-w-0 p-3">
				<TimeChart
					title={`Answers per ${unit}`}
					testId="chart-volume"
					buckets={bucketLabels}
					{axisLabels}
					series={[
						{
							key: 'attempts',
							label: 'Answers',
							kind: 'bars',
							values: stats.series.map((b) => b.attempts),
							color: 'var(--ag-accent)'
						}
					]}
					format={(v: number) => Math.round(v).toLocaleString('en-GB')}
					notes={stats.series.map((b) => `${b.correct} correct`)}
				/>
			</div>
			<div class="card min-w-0 p-3">
				<TimeChart
					title="Accuracy"
					testId="chart-accuracy"
					buckets={bucketLabels}
					{axisLabels}
					series={stats.granularity === 'day'
						? [
								{
									key: 'accuracy',
									label: 'Daily accuracy',
									kind: 'points',
									values: stats.series.map((b) => b.accuracy),
									color: 'var(--ag-accent)'
								},
								{
									key: 'rolling',
									label: '7-day rolling',
									kind: 'line',
									values: stats.series.map((b) => b.rolling7),
									color: 'var(--ag-text-muted)'
								}
							]
						: [
								{
									key: 'accuracy',
									label: 'Weekly accuracy',
									kind: 'line',
									values: stats.series.map((b) => b.accuracy),
									color: 'var(--ag-accent)'
								}
							]}
					format={(v: number) => formatPercent(v)}
					yMax={1}
					notes={stats.series.map((b) =>
						stats.granularity === 'day'
							? `${b.correct}/${b.attempts} that day; ${b.rollingAttempts} answers in 7 days`
							: `${b.correct}/${b.attempts}`
					)}
				/>
			</div>
			<div class="card min-w-0 p-3 lg:col-span-2">
				<TimeChart
					title="Median response time"
					testId="chart-response"
					buckets={bucketLabels}
					{axisLabels}
					series={[
						{
							key: 'median',
							label: 'Median response time',
							kind: 'line',
							values: stats.series.map((b) => b.medianResponseMs),
							color: 'var(--ag-accent)'
						}
					]}
					format={(v: number) => seconds(v)}
					notes={stats.series.map((b) => plural(b.responseSamples, 'timed answer'))}
				/>
			</div>
		</div>
	</section>

	<section aria-labelledby="categories-heading" class="mt-8">
		<h2 id="categories-heading" class="text-lg font-semibold">By category</h2>
		<!-- Scrollable on small screens: focusable so keyboard users can scroll it (WCAG 2.1.1). -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			class="card mt-3 overflow-x-auto"
			role="region"
			aria-label="By category table"
			tabindex="0"
		>
			<table class="w-full text-sm" data-testid="category-table">
				<thead class="text-left text-muted">
					<tr>
						<th scope="col" class="p-2 font-medium">Category</th>
						<th scope="col" class="p-2 text-right font-medium">Answers</th>
						<th scope="col" class="p-2 text-right font-medium">Accuracy</th>
						<th scope="col" class="p-2 text-right font-medium">Median time</th>
						<th scope="col" class="p-2 text-right font-medium">Replays / answer</th>
						<th scope="col" class="p-2 text-right font-medium">No-replay accuracy</th>
					</tr>
				</thead>
				<tbody>
					{#each CATEGORIES as category (category)}
						{@const c = stats.byCategory[category]}
						{#if !filters.category || filters.category === category}
							<tr class="border-t border-border" data-category={category}>
								<th scope="row" class="p-2 text-left font-normal">
									{#if filters.category}
										{categoryLabels[category]}
									{:else}
										<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
										<a href={href({ category })}>{categoryLabels[category]}</a>
									{/if}
								</th>
								<td class="p-2 text-right font-mono">{c.attempts}</td>
								<td class="p-2 text-right font-mono">{formatPercent(c.accuracy)}</td>
								<td class="p-2 text-right font-mono">
									{c.medianResponseMs === null ? '—' : seconds(c.medianResponseMs)}
									<span class="block text-xs text-muted">n = {c.responseSamples}</span>
								</td>
								<td class="p-2 text-right font-mono">
									{c.meanReplays.value === null ? '—' : c.meanReplays.value.toFixed(2)}
								</td>
								<td class="p-2 text-right font-mono">
									{ratioText(c.noReplayAccuracy)}
									<span class="block text-xs text-muted">n = {c.noReplayAccuracy.denominator}</span>
								</td>
							</tr>
						{/if}
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<section aria-labelledby="skills-heading" class="mt-8">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 id="skills-heading" class="text-lg font-semibold">By structure</h2>
			<nav aria-label="Sort structures" class="flex gap-1 text-sm">
				{#each SKILL_SORTS as sort (sort)}
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a
						href={href({ sort: sort === 'weakest' ? null : sort })}
						class={[
							'rounded-full px-3 py-1 no-underline',
							sort === stats.sort
								? 'bg-accent-soft font-semibold text-fg'
								: 'text-muted hover:bg-surface-muted hover:text-fg'
						]}
						aria-current={sort === stats.sort ? 'true' : undefined}
						data-sveltekit-noscroll
					>
						{sortLabels[sort]}
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{/each}
			</nav>
		</div>
		<p class="text-xs text-muted">
			The range is a 95% Wilson interval: an approximate guide to uncertainty, not proof of a
			difference. Structures with fewer than 10 answers are marked “low data” and listed last.
		</p>
		<!-- Scrollable on small screens: focusable so keyboard users can scroll it (WCAG 2.1.1). -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			class="card mt-3 overflow-x-auto"
			role="region"
			aria-label="By structure table"
			tabindex="0"
		>
			<table class="w-full text-sm" data-testid="skills-table">
				<thead class="text-left text-muted">
					<tr>
						<th scope="col" class="p-2 font-medium">Structure</th>
						<th scope="col" class="p-2 text-right font-medium">Answers</th>
						<th scope="col" class="p-2 text-right font-medium">Accuracy</th>
						<th scope="col" class="hidden p-2 text-right font-medium sm:table-cell">
							Likely range
						</th>
						<th scope="col" class="hidden p-2 text-right font-medium sm:table-cell">Median time</th>
						<th scope="col" class="hidden p-2 text-right font-medium sm:table-cell">
							Replays / answer
						</th>
					</tr>
				</thead>
				<tbody>
					{#each stats.skills as skill (`${skill.category}:${skill.target}`)}
						<tr class="border-t border-border" data-skill={`${skill.category}:${skill.target}`}>
							<th scope="row" class="p-2 text-left font-normal">
								{label(skill.category, skill.target)}
								{#if !filters.category}
									<span class="text-xs text-muted">· {categoryLabels[skill.category]}</span>
								{/if}
								{#if skill.lowData}
									<span class="ml-1 rounded-full bg-surface-muted px-1.5 py-0.5 text-xs text-muted">
										Low data
									</span>
								{/if}
							</th>
							<td class="p-2 text-right font-mono">{skill.attempts}</td>
							<td class="p-2 text-right font-mono">
								{formatPercent(skill.accuracy)}
								<span class="block text-xs text-muted">{skill.correct} correct</span>
							</td>
							<td class="hidden p-2 text-right font-mono text-muted sm:table-cell">
								{skill.interval
									? `${formatPercent(skill.interval.low)}–${formatPercent(skill.interval.high)}`
									: '—'}
							</td>
							<td class="hidden p-2 text-right font-mono sm:table-cell">
								{skill.medianResponseMs === null ? '—' : seconds(skill.medianResponseMs)}
								<span class="block text-xs text-muted">n = {skill.responseSamples}</span>
							</td>
							<td class="hidden p-2 text-right font-mono sm:table-cell">
								{skill.meanReplays === null ? '—' : skill.meanReplays.toFixed(2)}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<section aria-labelledby="confusion-heading" class="mt-8">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h2 id="confusion-heading" class="text-lg font-semibold">Confusion matrix</h2>
			{#if matrix}
				<nav aria-label="Matrix values" class="flex gap-1 text-sm">
					{#each [['rows', 'Row %'], ['counts', 'Counts']] as const as [view, text] (view)}
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						<a
							href={href({ matrix: view === 'rows' ? null : view })}
							class={[
								'rounded-full px-3 py-1 no-underline',
								view === data.matrixView
									? 'bg-accent-soft font-semibold text-fg'
									: 'text-muted hover:bg-surface-muted hover:text-fg'
							]}
							aria-current={view === data.matrixView ? 'true' : undefined}
							data-sveltekit-noscroll
						>
							{text}
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/each}
				</nav>
			{/if}
		</div>
		{#if !matrix || !matrixCategory}
			<p class="mt-2 text-sm text-muted" data-testid="confusion-choose">
				Interval, scale, and chord answers never share a matrix. Choose a category:
				{#each CATEGORIES as category, i (category)}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
					<a href={href({ category })}>{categoryLabels[category]}</a>{i < CATEGORIES.length - 1
						? ', '
						: '.'}
				{/each}
			</p>
		{:else}
			<p class="text-xs text-muted">
				Rows: the correct answer. Columns: the answer you chose.
				{data.matrixView === 'rows'
					? 'Each row shows how your answers to that structure were distributed.'
					: 'Each cell counts answers.'}
				A dot (·) means that answer was never offered for that structure, so it says nothing about confusion.
			</p>
			{#if matrix.optionSets > 1}
				<p
					class="mt-2 rounded-md border border-border bg-surface-muted p-2 text-sm"
					role="note"
					data-testid="confusion-warning"
				>
					These answers come from {matrix.optionSets} different sets of answer options. A structure offered
					less often can look less confused. Filter by one configuration to compare like with like.
				</p>
			{/if}
			<!-- Scrollable on small screens: focusable so keyboard users can scroll it (WCAG 2.1.1). -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="card mt-3 overflow-x-auto"
				role="region"
				aria-label="Confusion matrix table"
				tabindex="0"
			>
				<table class="text-sm" data-testid="confusion-table">
					<thead>
						<tr>
							<td class="p-2"></td>
							{#each matrix.labels as id (id)}
								<th
									scope="col"
									class="p-2 text-right align-bottom text-xs font-medium whitespace-nowrap text-muted"
								>
									{label(matrixCategory, id)}
								</th>
							{/each}
							<th scope="col" class="p-2 text-right text-xs font-medium text-muted">Total</th>
						</tr>
					</thead>
					<tbody>
						{#each matrix.rows as row (row.target)}
							<tr class="border-t border-border" data-target={row.target}>
								<th scope="row" class="p-2 text-left font-normal whitespace-nowrap">
									{label(matrixCategory, row.target)}
								</th>
								{#each row.cells as cell (cell.selected)}
									{@const diagonal = cell.selected === row.target}
									{@const shade = cell.proportion ?? 0}
									<td
										class={['p-2 text-right font-mono', diagonal && 'font-semibold']}
										style:background-color={cell.exposures > 0 && shade > 0
											? `color-mix(in srgb, var(--ag-accent) ${Math.round(12 + shade * 40)}%, transparent)`
											: undefined}
										data-selected={cell.selected}
										data-count={cell.count}
										title={cell.exposures === 0
											? 'Never offered for this structure'
											: `${label(matrixCategory, row.target)} answered as ${label(matrixCategory, cell.selected)}: ${cell.count} of ${row.total} (offered ${plural(cell.exposures, 'time')})`}
									>
										{#if cell.exposures === 0}
											<span class="text-muted" aria-label="never offered">·</span>
										{:else if data.matrixView === 'counts'}
											{cell.count}
										{:else}
											{cell.proportion === null ? '—' : formatPercent(cell.proportion)}
										{/if}
									</td>
								{/each}
								<td class="p-2 text-right font-mono text-muted">{row.total}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
{/if}

<section aria-labelledby="estimates-heading" class="mt-10" data-testid="skill-estimates">
	<h2 id="estimates-heading" class="text-lg font-semibold">Skill estimates</h2>
	<p class="text-xs text-muted">
		Last {SKILL_MODEL.windowDays} days of practice and adaptive sessions, not affected by the filters
		above. Each table is one comparable setup (same answers, playback, and instrument). The estimate is
		a smoothed accuracy, (correct + 1) / (answers + 2), with its uncertainty (±1 standard deviation);
		it is what adaptive sessions use to choose questions.
	</p>
	{#if !data.skillEstimates}
		<p class="mt-2 text-sm text-muted">
			Choose a category to see its estimates:
			{#each CATEGORIES as category, i (category)}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={href({ category })}>{categoryLabels[category]}</a>{i < CATEGORIES.length - 1
					? ', '
					: '.'}
			{/each}
		</p>
	{:else if data.skillEstimates.length === 0}
		<p class="mt-2 text-sm text-muted">
			No practice in this category in the last {SKILL_MODEL.windowDays} days.
		</p>
	{:else}
		<div class="mt-3 grid gap-4 lg:grid-cols-2">
			{#each data.skillEstimates as group (group.context.pool.join('+') + group.context.playback)}
				<div
					class="card min-w-0 p-3"
					data-context={`${group.context.playback}|${group.context.pool.join('+')}`}
				>
					<p class="text-sm font-semibold">
						{group.context.pool.length} answers · {playbackName(group.context.playback)}
						<span class="font-normal text-muted">· {plural(group.attempts, 'answer')}</span>
					</p>
					<table class="mt-2 w-full text-sm">
						<thead class="text-left text-xs text-muted">
							<tr>
								<th scope="col" class="py-1 font-medium">Structure</th>
								<th scope="col" class="py-1 text-right font-medium">Estimate</th>
								<th scope="col" class="py-1 text-right font-medium">Answers</th>
							</tr>
						</thead>
						<tbody>
							{#each [...group.estimates].sort((a, b) => a.mean - b.mean) as estimate (estimate.target)}
								<tr class="border-t border-border">
									<th scope="row" class="py-1 text-left font-normal">
										{label(group.context.category, estimate.target)}
									</th>
									<td class="py-1 text-right font-mono">
										{formatPercent(estimate.mean)}
										<span class="text-xs text-muted">± {Math.round(estimate.sd * 100)}</span>
									</td>
									<td class="py-1 text-right font-mono">
										{estimate.attempts}
										{#if estimate.attempts < 10}<span class="text-xs text-muted">(few)</span>{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/each}
		</div>
	{/if}
</section>

<section aria-labelledby="assessment-heading" class="mt-10" data-testid="assessment-trends">
	<h2 id="assessment-heading" class="text-lg font-semibold">Assessment trends</h2>
	<p class="text-xs text-muted">
		All time, separate from practice{filters.category
			? `; ${categoryLabels[filters.category].toLowerCase()} only`
			: ''}. Each point is the first completed run of a week (Monday to Sunday). Runs ended early
		are not included, and each protocol version has its own trend.
	</p>
	<div class="mt-3 grid gap-6 lg:grid-cols-2">
		{#each data.assessments.protocols.filter((p) => !filters.category || p.category === filters.category) as protocol (protocol.id)}
			<div class="card min-w-0 p-3" data-protocol={protocol.id}>
				{#if protocol.weekly.length === 0}
					<p class="font-semibold">
						{protocol.name} <span class="text-xs font-normal text-muted">({protocol.id})</span>
					</p>
					<p class="mt-2 text-sm text-muted">
						No completed run yet{protocol.incompleteRuns > 0
							? ` (${plural(protocol.incompleteRuns, 'incomplete run')} not counted)`
							: ''}.
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
						<a href={`${resolve('/train')}#assessments`}>Take it from Train</a>.
					</p>
				{:else}
					<TimeChart
						title={`${protocol.name} (${protocol.id})`}
						testId={`chart-${protocol.id}`}
						buckets={protocol.weekly.map((w) => `Week of ${formatDayMonth(w.week)}`)}
						axisLabels={protocol.weekly.map((w) => formatDayMonth(w.week))}
						series={[
							{
								key: 'score',
								label: 'Weekly result',
								kind: 'line',
								values: protocol.weekly.map((w) => w.accuracy),
								color: 'var(--ag-accent)'
							},
							{
								key: 'chance',
								label: 'Chance (guessing)',
								kind: 'line',
								values: protocol.weekly.map(() => protocol.chance),
								color: 'var(--ag-text-muted)',
								dashed: true
							}
						]}
						format={(v: number) => formatPercent(v)}
						yMax={1}
						notes={protocol.weekly.map(
							(w) =>
								`${w.run.correct}/${w.run.attempts} correct` +
								(w.run.medianResponseMs === null
									? ''
									: `, median ${seconds(w.run.medianResponseMs)}`) +
								(w.otherRuns.length > 0
									? `; ${w.otherRuns.length} more run(s) that week, not counted`
									: '')
						)}
					/>
					<p class="mt-1 text-xs text-muted">
						{plural(protocol.completedRuns, 'completed run')}{protocol.incompleteRuns > 0
							? `; ${plural(protocol.incompleteRuns, 'incomplete run')} not counted`
							: ''}.
					</p>
				{/if}
			</div>
		{/each}
	</div>
</section>
