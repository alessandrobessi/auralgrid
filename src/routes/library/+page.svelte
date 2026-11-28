<script lang="ts">
	import { onMount } from 'svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import StatusNotice from '#lib/components/ui/StatusNotice.svelte';
	import { loadBrowserAudioEngine } from '#lib/audio/browser.js';
	import { PreviewPlayer } from '#lib/audio/preview-player.svelte.js';
	import { CHORDS, INTERVALS, SCALES } from '#lib/core/music/catalog.js';
	import {
		DEFAULT_ROOT_MAX_MIDI,
		DEFAULT_ROOT_MIN_MIDI,
		midiToNoteName
	} from '#lib/core/music/midi.js';
	import {
		DEFAULT_TEMPO_BPM,
		chordPattern,
		intervalPattern,
		scalePattern,
		type AudioPattern,
		type IntervalPlayback,
		type ScaleDirection
	} from '#lib/core/music/patterns.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const player = new PreviewPlayer(loadBrowserAudioEngine);
	// svelte-ignore state_referenced_locally
	player.setVolume(data.settings.volume);

	const roots = Array.from(
		{ length: DEFAULT_ROOT_MAX_MIDI - DEFAULT_ROOT_MIN_MIDI + 1 },
		(_, i) => DEFAULT_ROOT_MIN_MIDI + i
	);
	let rootMidi = $state(60);
	const rootName = $derived(midiToNoteName(rootMidi));

	const intervalModes: { id: IntervalPlayback; label: string }[] = [
		{ id: 'ascending', label: 'Ascending' },
		{ id: 'descending', label: 'Descending' },
		{ id: 'harmonic', label: 'Harmonic' }
	];
	const scaleModes: { id: ScaleDirection; label: string }[] = [
		{ id: 'ascending', label: 'Ascending' },
		{ id: 'descending', label: 'Descending' },
		{ id: 'both', label: 'Up and down' }
	];

	const formatOffsets = (offsets: readonly number[]) => offsets.join(' · ');

	function play(pattern: AudioPattern, label: string) {
		void player.play(pattern, `${label} from ${rootName}`);
	}

	onMount(() => {
		player.preload();
		return () => player.stop();
	});
</script>

<PageHeader
	title="Library"
	description="Listen to every interval, scale, and chord used in the exercises."
/>

<StatusNotice heading="Preview" plannedIn="M11">
	<p>
		This is an early listening preview of the catalog. Filters, fuller explanations, and the
		complete reference library are planned for milestone M11. Listening here is never recorded as
		training.
	</p>
</StatusNotice>

<section
	aria-label="Playback controls"
	class="sticky top-0 z-10 mt-6 flex flex-wrap items-end gap-4 rounded-lg border border-border bg-surface p-4"
>
	<label class="flex flex-col gap-1 text-sm">
		Root note
		<select bind:value={rootMidi}>
			{#each roots as midi (midi)}
				<option value={midi}>{midiToNoteName(midi)}</option>
			{/each}
		</select>
	</label>

	<label class="flex flex-col gap-1 text-sm">
		Volume
		<input
			type="range"
			min="0"
			max="1"
			step="0.05"
			value={player.volume}
			oninput={(event) => player.setVolume(Number(event.currentTarget.value))}
			class="h-10 w-36 accent-(--ag-accent)"
		/>
	</label>

	<div class="flex min-w-48 flex-1 flex-wrap items-center justify-end gap-3">
		<p role="status" aria-live="polite" class="text-sm text-muted" data-testid="playback-status">
			{#if player.status === 'loading'}
				Loading audio…
			{:else if player.status === 'playing'}
				<span class="inline-flex items-center gap-2 text-fg">
					<span aria-hidden="true" class="size-2 rounded-full bg-accent motion-safe:animate-pulse"
					></span>
					Playing: {player.current}
				</span>
			{:else if player.status === 'error'}
				Audio unavailable
			{:else}
				Ready · {DEFAULT_TEMPO_BPM} BPM
			{/if}
		</p>
		<button
			type="button"
			class="btn btn-secondary"
			disabled={player.status !== 'playing' && player.status !== 'loading'}
			onclick={() => player.stop()}
		>
			Stop
		</button>
	</div>

	{#if player.status === 'error' && player.error}
		<div role="alert" class="flex w-full flex-wrap items-center gap-3 text-sm text-danger">
			<span>{player.error}</span>
			<button type="button" class="btn btn-secondary" onclick={() => player.retry()}>Retry</button>
		</div>
	{/if}
</section>

<section aria-labelledby="intervals-heading" class="mt-8">
	<h2 id="intervals-heading" class="text-xl font-semibold">Intervals</h2>
	<ul class="mt-3 divide-y divide-border rounded-lg border border-border bg-surface">
		{#each INTERVALS as interval (interval.id)}
			<li class="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="interval">
				<div class="min-w-0">
					<p class="font-medium">
						{interval.name}
						<span class="ml-1 font-mono text-sm text-muted">{interval.id}</span>
					</p>
					<p class="text-sm text-muted">
						{interval.semitones}
						{interval.semitones === 1 ? 'semitone' : 'semitones'} — {interval.description}
					</p>
				</div>
				<div class="flex flex-wrap gap-2">
					{#each intervalModes as mode (mode.id)}
						<button
							type="button"
							class="btn btn-secondary"
							aria-label={`Play ${interval.name} ${mode.label.toLowerCase()}`}
							onclick={() =>
								play(
									intervalPattern(rootMidi, interval.semitones, mode.id),
									`${interval.name} (${mode.label.toLowerCase()})`
								)}
						>
							{mode.label}
						</button>
					{/each}
				</div>
			</li>
		{/each}
	</ul>
</section>

<section aria-labelledby="scales-heading" class="mt-8">
	<h2 id="scales-heading" class="text-xl font-semibold">Scales</h2>
	<p class="mt-1 text-sm text-muted">
		Scales are played over one octave, including the upper tonic. Scales with fewer notes are also
		recognisable by their note count.
	</p>
	<ul class="mt-3 divide-y divide-border rounded-lg border border-border bg-surface">
		{#each SCALES as scale (scale.id)}
			<li class="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="scale">
				<div class="min-w-0">
					<p class="font-medium">{scale.name}</p>
					<p class="text-sm text-muted">
						<span class="font-mono">{formatOffsets(scale.offsets)}</span> — {scale.description}
					</p>
				</div>
				<div class="flex flex-wrap gap-2">
					{#each scaleModes as mode (mode.id)}
						<button
							type="button"
							class="btn btn-secondary"
							aria-label={`Play ${scale.name} ${mode.label.toLowerCase()}`}
							onclick={() =>
								play(
									scalePattern(rootMidi, scale.offsets, mode.id),
									`${scale.name} (${mode.label.toLowerCase()})`
								)}
						>
							{mode.label}
						</button>
					{/each}
				</div>
			</li>
		{/each}
	</ul>
</section>

<section aria-labelledby="chords-heading" class="mt-8">
	<h2 id="chords-heading" class="text-xl font-semibold">Chords</h2>
	<p class="mt-1 text-sm text-muted">Root position, all notes played together.</p>
	<ul class="mt-3 divide-y divide-border rounded-lg border border-border bg-surface">
		{#each CHORDS as chord (chord.id)}
			<li class="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="chord">
				<div class="min-w-0">
					<p class="font-medium">{chord.name}</p>
					<p class="text-sm text-muted">
						<span class="font-mono">{formatOffsets(chord.offsets)}</span> — {chord.description}
					</p>
				</div>
				<button
					type="button"
					class="btn btn-secondary"
					aria-label={`Play ${chord.name} chord`}
					onclick={() => play(chordPattern(rootMidi, chord.offsets), `${chord.name} chord`)}
				>
					Play
				</button>
			</li>
		{/each}
	</ul>
</section>
