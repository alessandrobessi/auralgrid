<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { AUDIO_CASES, runAudioCheck, type CaseResult } from '#lib/audio/audio-check.js';
	import { loadBrowserAudioEngine, loadOfflineRenderer } from '#lib/audio/browser.js';
	import { PreviewPlayer } from '#lib/audio/preview-player.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const player = new PreviewPlayer(loadBrowserAudioEngine);
	// svelte-ignore state_referenced_locally
	player.setVolume(data.settings.volume);
	onMount(() => () => player.stop());

	let status = $state<'idle' | 'running' | 'done' | 'error'>('idle');
	let results = $state<CaseResult[]>([]);
	let message = $state<string | null>(null);
	const passed = $derived(results.filter((r) => r.pass).length);

	async function run() {
		status = 'running';
		message = null;
		try {
			const { render, offsetSec } = await loadOfflineRenderer();
			results = await runAudioCheck(render, offsetSec);
			status = 'done';
		} catch (error) {
			status = 'error';
			message = `The audio check could not run in this browser: ${String(error)}`;
		}
	}

	const format = (value: number, unit: string) =>
		`${Number.isFinite(value) ? value.toFixed(unit === '' ? 2 : 1) : '−∞'}${unit ? ` ${unit}` : ''}`;
</script>

<PageHeader
	title="Audio check"
	description="Measure the synthesizer in this browser, and listen to the same test cases."
/>

<div class="card space-y-3 p-5 text-sm">
	<p>
		The check renders each case silently through the same sound chain as training and measures it:
		clipping (peak level), clicks (sudden jumps in the waveform), notes that keep sounding, overlap
		between sequential notes, chord loudness, and the volume curve. It cannot judge how it sounds;
		use the Listen buttons for that.
	</p>
	<div class="flex flex-wrap items-center gap-3">
		<button
			type="button"
			class="btn btn-primary"
			disabled={status === 'running'}
			onclick={run}
			data-testid="run-audio-check"
		>
			{status === 'running' ? 'Measuring…' : 'Run audio check'}
		</button>
		{#if status === 'done'}
			<p role="status" data-testid="audio-check-summary" class="font-medium">
				{passed} of {results.length} checks passed
			</p>
		{/if}
		<a href={resolve('/library')} class="ml-auto">Back to the library</a>
	</div>
	{#if message}<p role="alert" class="text-danger">{message}</p>{/if}
</div>

<ul class="mt-6 space-y-3" aria-label="Audio test cases">
	{#each status === 'done' ? results : AUDIO_CASES.map( (c) => ({ ...c, metrics: [], pass: true }) ) as item (item.id)}
		<li
			class="card p-4"
			data-case={item.id}
			data-pass={status === 'done' ? String(item.pass) : undefined}
		>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<p class="font-medium">
					{item.label}
					{#if status === 'done'}
						<span class={['ml-2 text-sm', item.pass ? 'text-accent' : 'text-danger']}>
							{item.pass ? '✓ Pass' : '✗ Fail'}
						</span>
					{/if}
				</p>
				<button
					type="button"
					class="btn btn-secondary"
					aria-label={`Listen: ${item.label}`}
					onclick={() => void player.play(item.pattern, item.label)}
				>
					Listen
				</button>
			</div>
			{#if item.metrics.length > 0}
				<dl class="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
					{#each item.metrics as m (m.name)}
						<div class="flex justify-between gap-3">
							<dt class="text-muted">{m.name}</dt>
							<dd class={['font-mono', m.pass ? '' : 'text-danger']}>
								{format(m.value, m.unit)}
								<span class="text-xs text-muted">(limit {format(m.limit, m.unit)})</span>
							</dd>
						</div>
					{/each}
				</dl>
			{/if}
		</li>
	{/each}
</ul>

<section class="card mt-6 p-5 text-sm" aria-labelledby="manual-heading">
	<h2 id="manual-heading" class="font-semibold">Manual listening checklist</h2>
	<p class="mt-1 text-muted">
		Record the browser, operating system, and device (speakers or headphones), then check:
	</p>
	<ol class="mt-2 list-decimal space-y-1 pl-5">
		<li>The first Listen starts sound (audio unlock), and Play again repeats it identically.</li>
		<li>No clicks or pops at note starts and ends, including when you press Stop mid-note.</li>
		<li>Sequential notes are distinct; chords are balanced and never distorted.</li>
		<li>The volume slider changes the level smoothly and predictably.</li>
		<li>Leaving the page stops the sound.</li>
	</ol>
</section>
