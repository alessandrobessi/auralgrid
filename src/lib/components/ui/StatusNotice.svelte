<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		/** Short status heading, e.g. "Not available yet". */
		heading: string;
		/** Roadmap milestone(s) in which the feature is planned, e.g. "M03". */
		plannedIn?: string;
		children: Snippet;
	}

	let { heading, plannedIn, children }: Props = $props();

	const headingId = $props.id();
</script>

<section
	aria-labelledby={headingId}
	data-testid="status-notice"
	class="rounded-lg border border-border bg-surface p-5"
>
	<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
		<h2 id={headingId} class="text-lg font-semibold">{heading}</h2>
		{#if plannedIn}
			<span class="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-muted">
				Planned: {plannedIn}
			</span>
		{/if}
	</div>
	<div class="mt-2 space-y-3 text-muted">
		{@render children()}
	</div>
</section>
