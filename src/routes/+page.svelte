<script lang="ts">
	import { resolve } from '$app/paths';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusNotice from '#lib/components/ui/StatusNotice.svelte';
</script>

<PageHeader title="Overview" description="Train your ear. Measure your progress." />

<StatusNotice heading="No training data yet" plannedIn="M03–M06">
	<p>
		Exercises are not available in this version, so no training has been recorded. Activity grids,
		accuracy, streaks, and recent sessions will appear here once real sessions are saved.
	</p>
	<p>
		<a href={resolve('/train')} class="btn btn-primary">Go to Train</a>
	</p>
</StatusNotice>
