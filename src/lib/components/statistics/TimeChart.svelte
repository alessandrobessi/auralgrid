<!--
	A small time chart in SVG (roadmap §9.2, AG-030; ADR 0011). No chart library.

	- One y axis from 0. Missing values (null) are gaps: no bar, no point, and lines break.
	- Marks: bars with rounded tops and a 2 px gap; 2 px lines; 8 px points.
	- Hover, touch, or keyboard (focus the chart, then arrow keys) shows every series' value for
	  a bucket. A table view lists the same numbers, so nothing depends on seeing the chart.
-->
<script lang="ts">
	interface Series {
		key: string;
		label: string;
		kind: 'bars' | 'points' | 'line';
		values: readonly (number | null)[];
		/** CSS colour (a theme variable). */
		color: string;
		/** Dashed line, for reference values such as chance level. */
		dashed?: boolean;
	}

	interface Props {
		title: string;
		/** One label per bucket, e.g. "3 Nov" or "3–9 Nov". */
		buckets: readonly string[];
		/** Shorter labels for the x axis (defaults to `buckets`). */
		axisLabels?: readonly string[];
		series: readonly Series[];
		/** Formats values for the axis, tooltip, and table. */
		format: (value: number) => string;
		/** Upper bound of the y axis; defaults to the largest value. */
		yMax?: number;
		/** Extra text per bucket for the tooltip and table, e.g. sample counts. */
		notes?: readonly string[];
		testId?: string;
	}

	let { title, buckets, axisLabels, series, format, yMax, notes, testId }: Props = $props();

	let width = $state(640);
	const height = 200;
	const margin = { top: 12, right: 12, bottom: 24, left: 44 };
	const plotWidth = $derived(Math.max(1, width - margin.left - margin.right));
	const plotHeight = height - margin.top - margin.bottom;

	const max = $derived.by(() => {
		if (yMax !== undefined) return yMax;
		const values = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
		return niceMax(Math.max(0, ...values));
	});

	function niceMax(value: number): number {
		if (value <= 0) return 1;
		const magnitude = 10 ** Math.floor(Math.log10(value));
		for (const step of [1, 2, 2.5, 5, 10]) {
			if (step * magnitude >= value) return step * magnitude;
		}
		return 10 * magnitude;
	}

	const ticks = $derived([0, max / 2, max]);
	const slot = $derived(plotWidth / Math.max(1, buckets.length));
	const x = (index: number) => margin.left + slot * (index + 0.5);
	const y = (value: number) => margin.top + plotHeight * (1 - value / max);

	/** Evenly spaced x labels, about 64 px apart, always including the last bucket. */
	const labelEvery = $derived(
		Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(plotWidth / 64))))
	);
	const showLabel = (index: number) =>
		(buckets.length - 1 - index) % labelEvery === 0 && x(index) - margin.left > 16;

	/** Path segments of a line series; a null value breaks the line. */
	function linePath(values: readonly (number | null)[]): string {
		let path = '';
		let drawing = false;
		values.forEach((value, index) => {
			if (value === null) {
				drawing = false;
				return;
			}
			path += `${drawing ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
			drawing = true;
		});
		return path;
	}

	/** A value with no neighbour would draw no line segment, so it always gets a point. */
	const isolated = (values: readonly (number | null)[], index: number) =>
		(values[index - 1] ?? null) === null && (values[index + 1] ?? null) === null;

	function barPath(index: number, value: number): string {
		const barWidth = Math.max(1, Math.min(24, slot - 2));
		const left = x(index) - barWidth / 2;
		const top = y(value);
		const bottom = margin.top + plotHeight;
		const radius = Math.min(4, barWidth / 2, bottom - top);
		return `M${left},${bottom}V${top + radius}Q${left},${top} ${left + radius},${top}H${left + barWidth - radius}Q${left + barWidth},${top} ${left + barWidth},${top + radius}V${bottom}Z`;
	}

	let active = $state<number | null>(null);
	const tooltipLeft = $derived(
		active === null ? 0 : Math.min(Math.max(x(active), 80), Math.max(80, width - 80))
	);

	function describe(index: number): string {
		if (buckets.length === 0) return 'No data';
		const parts = series.map((s) => {
			const value = s.values[index];
			return `${s.label}: ${value === null ? 'no data' : format(value)}`;
		});
		const note = notes?.[index];
		return `${buckets[index]} — ${parts.join('; ')}${note ? ` (${note})` : ''}`;
	}

	function onKeydown(event: KeyboardEvent) {
		if (buckets.length === 0) return;
		const last = buckets.length - 1;
		const moves: Record<string, () => number> = {
			ArrowRight: () => Math.min(last, (active ?? -1) + 1),
			ArrowLeft: () => Math.max(0, (active ?? last + 1) - 1),
			Home: () => 0,
			End: () => last
		};
		if (event.key in moves) {
			event.preventDefault();
			active = moves[event.key]();
		} else if (event.key === 'Escape') {
			active = null;
		}
	}

	const tableId = $props.id();
</script>

{#snippet value(v: number | null)}{v === null ? '—' : format(v)}{/snippet}

<figure class="m-0 min-w-0" data-testid={testId}>
	<figcaption class="flex flex-wrap items-baseline justify-between gap-2">
		<span class="font-semibold">{title}</span>
		{#if series.length > 1}
			<span class="flex flex-wrap gap-3 text-xs text-muted">
				{#each series as s (s.key)}
					<span class="inline-flex items-center gap-1">
						<svg width="16" height="8" aria-hidden="true">
							{#if s.kind === 'line'}
								<line
									x1="0"
									x2="16"
									y1="4"
									y2="4"
									stroke={s.color}
									stroke-width="2"
									stroke-dasharray={s.dashed ? '4 3' : undefined}
								/>
							{:else if s.kind === 'points'}
								<circle cx="8" cy="4" r="4" fill={s.color} />
							{:else}
								<rect x="3" y="0" width="10" height="8" rx="2" fill={s.color} />
							{/if}
						</svg>
						{s.label}
					</span>
				{/each}
			</span>
		{/if}
	</figcaption>

	<div
		class="relative mt-2 rounded-md focus-visible:outline-2"
		bind:clientWidth={width}
		role="slider"
		tabindex="0"
		aria-label={`${title}: use the left and right arrow keys to read the values`}
		aria-valuemin={0}
		aria-valuemax={Math.max(0, buckets.length - 1)}
		aria-valuenow={active ?? buckets.length - 1}
		aria-valuetext={describe(active ?? buckets.length - 1)}
		aria-describedby={tableId}
		onkeydown={onKeydown}
		onblur={() => (active = null)}
		onpointerleave={() => (active = null)}
	>
		<svg
			viewBox={`0 0 ${width} ${height}`}
			class="block h-auto w-full overflow-visible"
			aria-hidden="true"
		>
			{#each ticks as tick (tick)}
				<line
					x1={margin.left}
					x2={margin.left + plotWidth}
					y1={y(tick)}
					y2={y(tick)}
					stroke="var(--ag-border)"
					stroke-width="1"
				/>
				<text
					x={margin.left - 6}
					y={y(tick)}
					text-anchor="end"
					dominant-baseline="middle"
					class="fill-muted text-[10px]"
				>
					{format(tick)}
				</text>
			{/each}
			{#each buckets as label, index (index)}
				{#if showLabel(index)}
					<text x={x(index)} y={height - 6} text-anchor="middle" class="fill-muted text-[10px]">
						{axisLabels?.[index] ?? label}
					</text>
				{/if}
			{/each}
			{#if active !== null}
				<line
					x1={x(active)}
					x2={x(active)}
					y1={margin.top}
					y2={margin.top + plotHeight}
					stroke="var(--ag-border-control)"
					stroke-width="1"
				/>
			{/if}
			{#each series as s (s.key)}
				{#if s.kind === 'bars'}
					{#each s.values as value, index (index)}
						{#if value !== null && value > 0}
							<path
								d={barPath(index, value)}
								fill={s.color}
								opacity={active === null || active === index ? 1 : 0.55}
							/>
						{/if}
					{/each}
				{:else}
					{#if s.kind === 'line'}
						<path
							d={linePath(s.values)}
							fill="none"
							stroke={s.color}
							stroke-width="2"
							stroke-dasharray={s.dashed ? '4 3' : undefined}
							stroke-linejoin="round"
						/>
					{/if}
					{#each s.values as value, index (index)}
						{#if value !== null && !s.dashed && (s.kind === 'points' || active === index || isolated(s.values, index))}
							<circle
								cx={x(index)}
								cy={y(value)}
								r={s.kind === 'points' ? 4 : 3}
								fill={s.color}
								stroke="var(--ag-surface)"
								stroke-width="2"
							/>
						{/if}
					{/each}
				{/if}
			{/each}
			{#each buckets as bucket, index (index)}
				<rect
					x={margin.left + slot * index}
					y={margin.top}
					width={slot}
					height={plotHeight}
					fill="transparent"
					role="presentation"
					data-bucket={bucket}
					onpointerenter={() => (active = index)}
					onpointerdown={() => (active = index)}
				/>
			{/each}
		</svg>

		{#if active !== null}
			<div
				class="pointer-events-none absolute top-0 z-10 w-max max-w-56 -translate-x-1/2 rounded-md border border-border bg-surface px-2 py-1 text-xs shadow-md"
				style:left={`${tooltipLeft}px`}
				data-testid={testId ? `${testId}-tooltip` : undefined}
			>
				<p class="font-semibold">{buckets[active]}</p>
				{#each series as s (s.key)}
					<p>
						<span class="text-muted">{s.label}:</span>
						{s.values[active] === null ? 'no data' : format(s.values[active]!)}
					</p>
				{/each}
				{#if notes?.[active]}<p class="text-muted">{notes[active]}</p>{/if}
			</div>
		{/if}
	</div>

	<details class="mt-1 text-xs">
		<summary class="cursor-pointer text-muted">Show as table</summary>
		<table id={tableId} class="mt-2 w-full text-left">
			<thead class="text-muted">
				<tr>
					<th scope="col" class="py-1 pr-2 font-medium">Period</th>
					{#each series as s (s.key)}
						<th scope="col" class="py-1 pr-2 text-right font-medium">{s.label}</th>
					{/each}
					{#if notes}<th scope="col" class="py-1 font-medium">Notes</th>{/if}
				</tr>
			</thead>
			<tbody>
				{#each buckets as label, index (index)}
					<tr class="border-t border-border">
						<th scope="row" class="py-1 pr-2 font-normal">{label}</th>
						{#each series as s (s.key)}
							<td class="py-1 pr-2 text-right font-mono">
								{@render value(s.values[index])}
							</td>
						{/each}
						{#if notes}<td class="py-1 text-muted">{notes[index]}</td>{/if}
					</tr>
				{/each}
			</tbody>
		</table>
	</details>
</figure>
