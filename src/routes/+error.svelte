<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';

	const notFound = $derived(page.status === 404);
</script>

<PageHeader
	title={notFound ? 'Page not found' : 'Something went wrong'}
	description={notFound
		? 'The page you requested does not exist.'
		: 'An unexpected error occurred. Saved training data is not affected. Please try again.'}
/>

<p class="text-sm text-muted">
	Error {page.status}{#if page.error?.reference}
		· Reference <span class="font-mono" data-testid="error-reference">{page.error.reference}</span>
	{/if}
</p>
<p class="mt-4 flex flex-wrap gap-3">
	{#if !notFound}
		<button type="button" class="btn btn-primary" onclick={() => location.reload()}>
			Try again
		</button>
	{/if}
	<a href={resolve('/')} class="btn btn-secondary">Back to Overview</a>
</p>
