<!-- AuralGrid mark: grid cells stacked like an equalizer (activity grid + sound). -->
<script lang="ts">
	let { class: className = 'size-8' }: { class?: string } = $props();
	const gradientId = $props.id();
	const columns = [2, 4, 1, 3];
	const xs = [11, 22.5, 34, 45.5];
	const ys = [45.5, 34, 22.5, 11];
</script>

<svg viewBox="0 0 64 64" class={className} aria-hidden="true">
	<defs>
		<linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
			<stop offset="0" stop-color="#1f8a57" />
			<stop offset="1" stop-color="#1f6f8b" />
		</linearGradient>
	</defs>
	<rect width="64" height="64" rx="15" fill={`url(#${gradientId})`} />
	{#each columns as height, column (column)}
		{#each { length: height }, row (row)}
			<rect
				x={xs[column]}
				y={ys[row]}
				width="7.5"
				height="7.5"
				rx="2"
				fill={row === height - 1 ? '#b8f0d2' : '#ffffff'}
				fill-opacity={row === height - 1 ? 1 : row === 0 ? 1 : 0.9}
			/>
		{/each}
	{/each}
</svg>
