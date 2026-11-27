<script lang="ts">
	import { resolve } from '$app/paths';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusNotice from '#lib/components/ui/StatusNotice.svelte';
</script>

<PageHeader title="Overview" description="Train your ear. Measure your progress." />

<StatusNotice heading="Dashboard coming soon" plannedIn="M06">
	<p>
		Training is available: every answer is saved as you go. Activity grids, accuracy, and streaks
		will appear on this page in milestone M06; until then, each session ends with its own summary.
	</p>
	<p>
		<a href={resolve('/train')} class="btn btn-primary">Start training</a>
	</p>
</StatusNotice>
