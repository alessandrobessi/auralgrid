<script lang="ts">
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusNotice from '#lib/components/ui/StatusNotice.svelte';
</script>

<PageHeader
	title="Statistics"
	description="Accuracy, response time, mistakes, and skill development over time."
/>

<StatusNotice heading="Statistics are not available yet" plannedIn="M07">
	<p>
		Trends, per-structure accuracy, and confusion matrices require recorded training data and are
		planned for milestone M07. No statistics are shown until they can be computed from real
		attempts.
	</p>
</StatusNotice>
