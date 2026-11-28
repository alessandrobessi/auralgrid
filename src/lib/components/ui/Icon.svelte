<!-- Small stroke icons (24 × 24), decorative: always paired with visible text. -->
<script lang="ts">
	type Name =
		| 'answers'
		| 'target'
		| 'calendar'
		| 'flame'
		| 'clock'
		| 'play'
		| 'chart'
		| 'grid'
		| 'trophy'
		| 'download';

	let { name, class: className = 'size-4' }: { name: Name; class?: string } = $props();
</script>

<svg
	viewBox="0 0 24 24"
	class={className}
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
>
	{#if name === 'answers'}
		<circle cx="12" cy="12" r="9" />
		<path d="m8.5 12.5 2.5 2.5 4.5-5" />
	{:else if name === 'target'}
		<circle cx="12" cy="12" r="9" />
		<circle cx="12" cy="12" r="5" />
		<circle cx="12" cy="12" r="1" fill="currentColor" />
	{:else if name === 'calendar'}
		<rect x="3.5" y="5" width="17" height="15" rx="2.5" />
		<path d="M3.5 10h17M8 3v4M16 3v4" />
	{:else if name === 'flame'}
		<path
			d="M12 21c-3.9 0-7-2.8-7-6.6 0-3 1.8-5 3.6-6.8.4 1.8 1.4 3 2.6 3.4C11 8 12.4 5.2 15 3c.3 3 1.6 4.6 2.7 6.1 1 1.4 1.3 2.6 1.3 4.3 0 4.2-3.1 7.6-7 7.6Z"
		/>
	{:else if name === 'clock'}
		<circle cx="12" cy="12" r="9" />
		<path d="M12 7v5l3 2" />
	{:else if name === 'play'}
		<path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor" stroke="none" />
	{:else if name === 'chart'}
		<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
	{:else if name === 'grid'}
		<rect x="4" y="4" width="6" height="6" rx="1.5" />
		<rect x="14" y="4" width="6" height="6" rx="1.5" />
		<rect x="4" y="14" width="6" height="6" rx="1.5" />
		<rect x="14" y="14" width="6" height="6" rx="1.5" />
	{:else if name === 'trophy'}
		<path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7" />
	{:else if name === 'download'}
		<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
	{/if}
</svg>
