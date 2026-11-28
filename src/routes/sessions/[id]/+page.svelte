<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import SessionSummary from '#lib/components/training/SessionSummary.svelte';
	import TrainingView from '#lib/components/training/TrainingView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.state.session.exerciseName} · AuralGrid</title>
</svelte:head>

{#if data.summary}
	<SessionSummary summary={data.summary} settings={data.settings} />
{:else}
	{#key data.state.session.id}
		<TrainingView
			initial={data.state}
			initialVolume={data.settings.volume}
			oncomplete={() => invalidateAll()}
		/>
	{/key}
{/if}
