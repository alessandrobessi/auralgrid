<script lang="ts">
	interface Props {
		title: string;
		description?: string;
	}

	let { title, description }: Props = $props();
</script>

<svelte:head>
	<title>{title} · AuralGrid</title>
</svelte:head>

<div class="mb-8">
	<h1 class="text-3xl font-bold tracking-tight">{title}</h1>
	{#if description}
		<p class="mt-1.5 text-muted">{description}</p>
	{/if}
</div>
