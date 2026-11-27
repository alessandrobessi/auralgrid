<script lang="ts">
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusNotice from '#lib/components/ui/StatusNotice.svelte';
</script>

<PageHeader title="Settings" description="Theme, timezone, instrument, volume, and data export." />

<StatusNotice heading="Settings are not available yet" plannedIn="M05">
	<p>
		Persistent preferences are planned for milestone M05. The interface currently follows your
		system light/dark preference.
	</p>
</StatusNotice>
