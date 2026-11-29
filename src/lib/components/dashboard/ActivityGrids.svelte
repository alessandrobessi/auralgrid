<!--
	Activity grids (roadmap §8.2, AG-026; ADR 0010): one grid per row of `grids`, all built from the
	same layout so the columns align on identical dates. Seven rows (Monday … Sunday), one column
	per calendar week. Cell intensity = scored attempts, in fixed buckets; every cell also carries
	a text label, so colour is never the only way to read the data.

	Keyboard: each grid is one tab stop. Arrow up/down moves one day, left/right one week, Home/End
	jump to the first/last day. Focus, click, tap, Enter, or Space selects a date in every grid.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import type { ActivityDay, Counts } from '#lib/contracts/activity.js';
	import {
		ACTIVITY_BUCKETS,
		activityLevel,
		type GridLayout
	} from '#lib/core/analytics/activity.js';
	import {
		describeCounts,
		formatDayMonth,
		formatLongDate,
		formatMonth
	} from '#lib/core/analytics/labels.js';
	import { addDays, type LocalDate } from '#lib/core/time/zoned.js';

	interface GridRow {
		key: string;
		label: string;
		/** Summary text shown next to the label, e.g. "42 answers, 81% correct". */
		summary: string;
		countsOf: (day: ActivityDay | undefined) => Counts;
	}

	interface Props {
		layout: GridLayout;
		days: Record<LocalDate, ActivityDay>;
		grids: GridRow[];
		/** The selected date, always an in-range date. */
		selected: LocalDate;
		onselect: (date: LocalDate) => void;
	}

	let { layout, days, grids, selected, onselect }: Props = $props();

	const weekdayNames = [
		'Monday',
		'Tuesday',
		'Wednesday',
		'Thursday',
		'Friday',
		'Saturday',
		'Sunday'
	];
	const visibleWeekdays = new Set([0, 2, 4]);
	const tables: Record<string, HTMLTableElement> = {};

	/**
	 * Visible month label for a column: on the week that contains the 1st of a month, and on the
	 * first column unless another label follows within two columns (they would overlap).
	 */
	const monthLabels = $derived.by(() => {
		const labels = layout.weeks.map((week) => {
			const first = week.find((cell) => cell.date.endsWith('-01'));
			return first ? formatMonth(first.date) : '';
		});
		if (labels[0] === '' && !labels[1] && !labels[2]) labels[0] = formatMonth(layout.start);
		return labels;
	});

	const cellSize = $derived(
		layout.period === '4w' ? 'size-7' : layout.period === '12w' ? 'size-5' : 'size-3'
	);

	function clamp(date: LocalDate): LocalDate {
		if (date < layout.start) return layout.start;
		if (date > layout.end) return layout.end;
		return date;
	}

	async function move(row: GridRow, date: LocalDate) {
		const target = clamp(date);
		onselect(target);
		await tick();
		tables[row.key]?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)?.focus();
	}

	function onKeydown(event: KeyboardEvent, row: GridRow) {
		const steps: Record<string, number> = {
			ArrowUp: -1,
			ArrowDown: 1,
			ArrowLeft: -7,
			ArrowRight: 7
		};
		if (event.key in steps) {
			event.preventDefault();
			void move(row, addDays(selected, steps[event.key]));
		} else if (event.key === 'Home') {
			event.preventDefault();
			void move(row, layout.start);
		} else if (event.key === 'End') {
			event.preventDefault();
			void move(row, layout.end);
		}
	}

	function cellLabel(row: GridRow, date: LocalDate): string {
		return `${row.label}, ${formatLongDate(date)}: ${describeCounts(row.countsOf(days[date]))}`;
	}
</script>

<!-- Scrollable on small screens: focusable so keyboard users can scroll it (WCAG 2.1.1). -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	class="relative overflow-x-auto pb-2"
	data-testid="activity-grids"
	role="region"
	aria-label="Activity grids"
	tabindex="0"
>
	<div class="inline-flex min-w-full flex-col gap-4">
		{#each grids as row, index (row.key)}
			{@const headingId = `grid-${row.key}-heading`}
			<section aria-labelledby={headingId}>
				<h3 id={headingId} class="mb-1 flex flex-wrap items-baseline gap-x-2 text-sm">
					<span class="font-semibold">{row.label}</span>
					<span class="text-muted" data-testid={`grid-summary-${row.key}`}>{row.summary}</span>
				</h3>
				<table
					bind:this={tables[row.key]}
					class="border-separate border-spacing-[3px]"
					data-testid={`grid-${row.key}`}
					aria-labelledby={headingId}
				>
					<thead class={index === 0 ? '' : 'sr-only'}>
						<tr>
							<td></td>
							{#each layout.weeks as week, column (week[0].date)}
								<th
									scope="col"
									class="relative h-3 p-0 text-left text-[0.65rem] leading-none font-normal whitespace-nowrap text-muted"
								>
									<!-- Positioned so a label never widens its column (grids must align). -->
									<span aria-hidden="true" class="absolute bottom-0 left-0">
										{monthLabels[column]}
									</span>
									<span class="sr-only">Week of {formatDayMonth(week[0].date)}</span>
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each weekdayNames as weekday, rowIndex (weekday)}
							<tr>
								<th
									scope="row"
									class="w-8 p-0 pr-1 text-left text-[0.65rem] leading-none font-normal text-muted"
								>
									<span aria-hidden="true">
										{visibleWeekdays.has(rowIndex) ? weekday.slice(0, 3) : ''}
									</span>
									<span class="sr-only">{weekday}</span>
								</th>
								{#each layout.weeks as week (week[0].date)}
									{@const cell = week[rowIndex]}
									<td class="p-0">
										{#if cell.inRange}
											{@const counts = row.countsOf(days[cell.date])}
											{@const label = cellLabel(row, cell.date)}
											<button
												type="button"
												class={[
													'activity-cell block rounded-[3px]',
													cellSize,
													cell.date === selected && 'is-selected'
												]}
												data-level={activityLevel(counts.attempts)}
												data-date={cell.date}
												data-count={counts.attempts}
												tabindex={cell.date === selected ? 0 : -1}
												aria-label={label}
												aria-current={cell.date === selected ? 'date' : undefined}
												title={label}
												onclick={() => onselect(cell.date)}
												onfocus={() => onselect(cell.date)}
												onkeydown={(event) => onKeydown(event, row)}
											></button>
										{:else}
											<span class={['block', cellSize]} data-out-of-range={cell.date}></span>
										{/if}
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/each}
	</div>
</div>

<div
	class="mt-2 flex flex-wrap items-center justify-end gap-1 text-xs text-muted"
	data-testid="activity-legend"
>
	<span class="mr-1">Answers per day:</span>
	<span class="inline-flex items-center gap-1 whitespace-nowrap">
		{#each ACTIVITY_BUCKETS as bucket (bucket.level)}
			<span
				class="activity-cell inline-block size-3 rounded-[3px]"
				data-level={bucket.level}
				aria-hidden="true"
			></span>
			<span class="mr-1.5 last:mr-0">{bucket.label}</span>
		{/each}
	</span>
</div>
