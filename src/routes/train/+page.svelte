<script lang="ts">
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusNotice from '#lib/components/ui/StatusNotice.svelte';
</script>

<PageHeader title="Train" description="Choose an exercise and start a practice session." />

<StatusNotice heading="Exercises are not available yet" plannedIn="M03–M04">
	<p>
		Interval recognition is the first exercise (milestone M03), followed by scale and chord
		recognition (M04). Until then there is nothing to practise and no session can be started.
	</p>
</StatusNotice>
