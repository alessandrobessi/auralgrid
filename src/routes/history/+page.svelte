<script lang="ts">
	import { resolve } from '$app/paths';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import type { HistoryFilters, SessionStatus } from '#lib/contracts/api.js';
	import { formatPercent } from '#lib/core/analytics/stats.js';
	import { formatDateTime, formatDuration } from '#lib/core/time/zoned.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const history = $derived(data.history);
	const filtered = $derived(Object.keys(history.filters).length > 0);
	const totalText = $derived(
		`${history.total} ${history.total === 1 ? 'session' : 'sessions'}` +
			(filtered ? ' match the filters' : '')
	);

	const statusLabels: Record<SessionStatus, string> = {
		active: 'In progress',
		completed: 'Completed',
		incomplete: 'Incomplete',
		abandoned: 'Abandoned'
	};
	const modeLabel = (mode: string) => mode[0].toUpperCase() + mode.slice(1);
	const categories = [
		{ id: 'interval', label: 'Intervals' },
		{ id: 'scale', label: 'Scales' },
		{ id: 'chord', label: 'Chords' },
		{ id: 'progression', label: 'Progressions' }
	];

	const newerQuery = $derived(pageQuery(history.page - 1));
	const olderQuery = $derived(pageQuery(history.page + 1));

	/** Query string (without `?`) for a page of the current filtered list. */
	function pageQuery(page: number): string {
		const filters: HistoryFilters = history.filters;
		const entries: [string, string][] = Object.entries(filters).filter(
			(entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== ''
		);
		if (page > 1) entries.push(['page', String(page)]);
		const query = entries
			.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
			.join('&');
		return query;
	}
</script>

<svelte:head>
	<title>History · AuralGrid</title>
</svelte:head>

<PageHeader title="History" description="Every training session, newest first." />

<form method="GET" class="card flex flex-wrap items-end gap-3 p-3">
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-muted">Category</span>
		<select name="category" value={history.filters.category ?? ''}>
			<option value="">All</option>
			{#each categories as category (category.id)}
				<option value={category.id}>{category.label}</option>
			{/each}
		</select>
	</label>
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-muted">Status</span>
		<select name="status" value={history.filters.status ?? ''}>
			<option value="">All</option>
			{#each Object.entries(statusLabels) as [id, label] (id)}
				<option value={id}>{label}</option>
			{/each}
		</select>
	</label>
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-muted">From</span>
		<input type="date" name="from" value={history.filters.from ?? ''} />
	</label>
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-muted">To</span>
		<input type="date" name="to" value={history.filters.to ?? ''} />
	</label>
	<button type="submit" class="btn btn-primary">Apply filters</button>
	{#if filtered}
		<a href={resolve('/history')} class="btn btn-secondary">Clear</a>
	{/if}
</form>
<p class="mt-2 text-xs text-muted">
	Dates are local to {history.timezone} (change it in Settings).
</p>

<p class="mt-4 text-sm text-muted" data-testid="history-total" aria-live="polite">
	{totalText}
</p>

{#if history.items.length === 0}
	<div class="card mt-4 p-6 text-center">
		{#if filtered}
			<p>No sessions match these filters.</p>
		{:else}
			<p>No sessions yet.</p>
			<a href={resolve('/train')} class="btn btn-primary mt-3">Start training</a>
		{/if}
	</div>
{:else}
	<!-- Narrow screens: one card per session, so no column is hidden behind a scroll. -->
	<ul class="mt-2 space-y-2 sm:hidden" aria-label="Sessions">
		{#each history.items as item (item.id)}
			<li class="card p-3 text-sm" data-session-id={item.id}>
				<a
					class="font-medium underline-offset-2 hover:underline"
					href={resolve('/sessions/[id]', { id: item.id })}
				>
					{item.exerciseName} · {formatDateTime(item.startedAt, history.timezone)}
				</a>
				<p class="text-xs text-muted">{item.presetName ?? 'Custom'} · {modeLabel(item.mode)}</p>
				<p class="mt-1">
					{statusLabels[item.status]} · {item.answeredCount}{item.questionCount === null
						? ''
						: ` / ${item.questionCount}`} answered · {formatPercent(item.accuracy)} ·
					{formatDuration(item.activeDurationMs)}
				</p>
				{#if item.status === 'active'}
					<a class="text-xs text-accent" href={resolve('/sessions/[id]', { id: item.id })}>
						Resume
					</a>
				{/if}
			</li>
		{/each}
	</ul>

	<!-- Scrollable on small screens: focusable so keyboard users can scroll it (WCAG 2.1.1). -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div
		class="card mt-2 hidden overflow-x-auto sm:block"
		role="region"
		aria-label="Sessions table"
		tabindex="0"
	>
		<table class="w-full text-sm" data-testid="history-table">
			<thead class="text-left text-muted">
				<tr>
					<th scope="col" class="p-2 font-medium">Started</th>
					<th scope="col" class="p-2 font-medium">Exercise</th>
					<th scope="col" class="p-2 font-medium">Status</th>
					<th scope="col" class="p-2 text-right font-medium">Answered</th>
					<th scope="col" class="p-2 text-right font-medium">Accuracy</th>
					<th scope="col" class="p-2 text-right font-medium">Practice time</th>
				</tr>
			</thead>
			<tbody>
				{#each history.items as item (item.id)}
					<tr class="border-t border-border" data-session-id={item.id}>
						<td class="p-2 whitespace-nowrap">
							<a
								class="underline-offset-2 hover:underline"
								href={resolve('/sessions/[id]', { id: item.id })}
							>
								{formatDateTime(item.startedAt, history.timezone)}
							</a>
						</td>
						<td class="p-2">
							{item.exerciseName}
							<span class="block text-xs text-muted">
								{item.presetName ?? 'Custom'} · {modeLabel(item.mode)}
							</span>
						</td>
						<td class="p-2">
							{statusLabels[item.status]}
							{#if item.status === 'active'}
								<a
									class="block text-xs text-accent"
									href={resolve('/sessions/[id]', { id: item.id })}
								>
									Resume
								</a>
							{/if}
						</td>
						<td class="p-2 text-right font-mono">
							{item.answeredCount}{item.questionCount === null ? '' : ` / ${item.questionCount}`}
						</td>
						<td class="p-2 text-right font-mono">
							{formatPercent(item.accuracy)}
							{#if item.answeredCount > 0}
								<span class="block text-xs text-muted">{item.correctCount} correct</span>
							{/if}
						</td>
						<td class="p-2 text-right font-mono">{formatDuration(item.activeDurationMs)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	{#if history.pageCount > 1}
		<!-- The path is resolved; only a query string is appended. -->
		<!-- eslint-disable svelte/no-navigation-without-resolve -->
		<nav class="mt-4 flex items-center justify-between text-sm" aria-label="Pagination">
			{#if history.page > 1}
				<a class="btn btn-secondary" href={`${resolve('/history')}?${newerQuery}`} rel="prev">
					← Newer
				</a>
			{:else}
				<span></span>
			{/if}
			<span class="text-muted" data-testid="history-page">
				Page {history.page} of {history.pageCount}
			</span>
			{#if history.page < history.pageCount}
				<a class="btn btn-secondary" href={`${resolve('/history')}?${olderQuery}`} rel="next">
					Older →
				</a>
			{:else}
				<span></span>
			{/if}
		</nav>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{/if}
{/if}
