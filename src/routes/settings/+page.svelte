<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusNotice from '#lib/components/ui/StatusNotice.svelte';
	import { INSTRUMENTS, THEMES, type Theme } from '#lib/contracts/settings.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const settings = $derived(data.settings);
	const errors = $derived<Record<string, string>>(
		form && 'fields' in form ? (form.fields ?? {}) : {}
	);

	const themeLabels: Record<Theme, string> = {
		system: 'Follow system',
		light: 'Light',
		dark: 'Dark'
	};
	const lengths = [
		{ value: '10', label: '10 questions' },
		{ value: '20', label: '20 questions' },
		{ value: '50', label: '50 questions' },
		{ value: 'unlimited', label: 'Unlimited' }
	];

	let saving = $state(false);
	let timezones = $state<string[]>([]);
	let deviceTimezone = $state<string | null>(null);
	// svelte-ignore state_referenced_locally
	let timezone = $state(settings.timezone);
	// svelte-ignore state_referenced_locally
	let volume = $state(settings.volume);

	onMount(() => {
		deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		try {
			timezones = Intl.supportedValuesOf('timeZone');
		} catch {
			timezones = [];
		}
	});
</script>

<svelte:head>
	<title>Settings · AuralGrid</title>
</svelte:head>

<PageHeader title="Settings" description="Preferences for this AuralGrid instance." />

<form
	method="POST"
	class="max-w-xl space-y-6"
	use:enhance={() => {
		saving = true;
		return async ({ update }) => {
			await update({ reset: false });
			saving = false;
		};
	}}
>
	<fieldset class="space-y-2">
		<legend class="font-semibold">Theme</legend>
		<div class="flex flex-wrap gap-4">
			{#each THEMES as theme (theme)}
				<label class="flex items-center gap-2 font-normal">
					<input type="radio" name="theme" value={theme} checked={settings.theme === theme} />
					{themeLabels[theme]}
				</label>
			{/each}
		</div>
	</fieldset>

	<div class="space-y-1">
		<label for="timezone" class="block">Timezone</label>
		<div class="flex flex-wrap gap-2">
			<input
				id="timezone"
				name="timezone"
				list="timezone-list"
				bind:value={timezone}
				autocomplete="off"
				spellcheck="false"
				aria-invalid={errors.timezone ? 'true' : undefined}
				aria-describedby="timezone-help"
				class="min-w-64 flex-1"
			/>
			{#if deviceTimezone && deviceTimezone !== timezone}
				<button
					type="button"
					class="btn btn-secondary"
					onclick={() => (timezone = deviceTimezone ?? timezone)}
				>
					Use {deviceTimezone}
				</button>
			{/if}
		</div>
		<datalist id="timezone-list">
			{#each timezones as zone (zone)}<option value={zone}></option>{/each}
		</datalist>
		<p id="timezone-help" class="text-sm text-muted">
			An IANA name such as Europe/Rome. Defines which calendar day a session belongs to in history
			and activity.
		</p>
		{#if errors.timezone}<p class="text-sm text-danger">{errors.timezone}</p>{/if}
	</div>

	<div class="space-y-1">
		<label for="defaultQuestionCount" class="block">Default session length</label>
		<select
			id="defaultQuestionCount"
			name="defaultQuestionCount"
			value={settings.defaultQuestionCount === null
				? 'unlimited'
				: String(settings.defaultQuestionCount)}
		>
			{#each lengths as length (length.value)}
				<option value={length.value}>{length.label}</option>
			{/each}
		</select>
		<p class="text-sm text-muted">
			Used when you start a new session; you can still change it there.
		</p>
	</div>

	<div class="space-y-1">
		<label for="instrument" class="block">Instrument</label>
		<select id="instrument" name="instrument" value={settings.instrument}>
			{#each INSTRUMENTS as instrument (instrument.id)}
				<option value={instrument.id}>{instrument.label}</option>
			{/each}
		</select>
		<p class="text-sm text-muted">The synthesizer is the only instrument in this version.</p>
	</div>

	<div class="space-y-1">
		<label for="volume" class="block">Default volume: {Math.round(volume * 100)}%</label>
		<input
			id="volume"
			name="volume"
			type="range"
			min="0"
			max="1"
			step="0.05"
			bind:value={volume}
			class="w-64 accent-(--ag-accent)"
		/>
		<p class="text-sm text-muted">Initial volume for training, the library, and replays.</p>
	</div>

	<div class="flex flex-wrap items-center gap-3">
		<button type="submit" class="btn btn-primary" disabled={saving}>
			{saving ? 'Saving…' : 'Save settings'}
		</button>
		<p role="status" aria-live="polite" class="text-sm">
			{#if form && 'saved' in form && form.saved}
				<span class="text-accent">Settings saved.</span>
			{:else if form && 'fields' in form}
				<span class="text-danger">Not saved: correct the highlighted fields.</span>
			{/if}
		</p>
	</div>
	<p class="text-sm text-muted">
		Changes apply to new sessions. Past sessions keep the configuration they were recorded with.
	</p>
</form>

<div class="mt-10 max-w-xl">
	<section aria-labelledby="export-heading" class="card p-5" data-testid="export">
		<h2 id="export-heading" class="text-lg font-semibold">Export your data</h2>
		<p class="mt-1 text-sm text-muted">
			Downloads are read-only: exporting never changes your data. Assessments still in progress are
			left out until they end.
		</p>
		<!-- The paths are resolved; only a query string is appended. -->
		<!-- eslint-disable svelte/no-navigation-without-resolve -->
		<ul class="mt-3 flex flex-wrap gap-2">
			<li>
				<a
					class="btn btn-secondary"
					href={`${resolve('/api/v1/export')}?format=csv`}
					download
					data-sveltekit-reload
				>
					Answers (CSV)
				</a>
			</li>
			<li>
				<a
					class="btn btn-secondary"
					href={`${resolve('/api/v1/export')}?format=json`}
					download
					data-sveltekit-reload
				>
					Everything (JSON)
				</a>
			</li>
		</ul>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
		<p class="mt-3 text-xs text-muted">
			The CSV has one row per answer, with UTC timestamps, your local date, the question, your
			answer, and the configuration; it opens in any spreadsheet. The JSON file contains every
			session, question, answer, setting, and assessment protocol, with a schema version.
		</p>
	</section>

	<StatusNotice heading="Backup and restore" plannedIn="M12">
		<p>
			An export is not a full backup. Until the documented backup procedure arrives (M12), stop the
			server and copy the whole data directory: the SQLite file configured by
			<code>DATABASE_PATH</code> together with its <code>-wal</code> and <code>-shm</code> files.
		</p>
	</StatusNotice>
</div>
