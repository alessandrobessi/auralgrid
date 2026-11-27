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
		: 'An unexpected error occurred. Please try again.'}
/>

<p class="text-sm text-muted">Error {page.status}</p>
<p class="mt-4"><a href={resolve('/')} class="btn btn-secondary">Back to Overview</a></p>
