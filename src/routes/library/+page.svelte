<script lang="ts">
	import { onMount } from 'svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { resolve } from '$app/paths';
	import { loadBrowserAudioEngine } from '#lib/audio/browser.js';
	import { PreviewPlayer } from '#lib/audio/preview-player.svelte.js';
	import { CHORDS, INTERVALS, SCALES } from '#lib/core/music/catalog.js';
	import {
		PROGRESSIONS,
		progressionChords,
		voiceProgression,
		type ProgressionDefinition
	} from '#lib/core/music/progressions.js';
	import {
		DEFAULT_ROOT_MAX_MIDI,
		DEFAULT_ROOT_MIN_MIDI,
		midiToNoteName
	} from '#lib/core/music/midi.js';
	import {
		DEFAULT_TEMPO_BPM,
		chordPattern,
		intervalPattern,
		progressionPattern,
		scalePattern,
		type AudioPattern,
		type ChordArrangement,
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

	const TEMPOS = [60, 80, 100, 120, 160] as const;
	let tempoBpm = $state<number>(DEFAULT_TEMPO_BPM);
	const timing = $derived({ tempoBpm });

	type Filter = 'all' | 'interval' | 'scale' | 'chord' | 'progression';
	const filters: { id: Filter; label: string }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'interval', label: 'Intervals' },
		{ id: 'scale', label: 'Scales' },
		{ id: 'chord', label: 'Chords' },
		{ id: 'progression', label: 'Progressions' }
	];
	let filter = $state<Filter>('all');
	let query = $state('');
	const normalized = $derived(query.trim().toLowerCase());
	const matches = (item: { id: string; name: string; aliases: readonly string[] }) =>
		normalized === '' ||
		[item.id, item.name, ...item.aliases].some((text) => text.toLowerCase().includes(normalized));
	const visibleIntervals = $derived(
		filter === 'all' || filter === 'interval' ? INTERVALS.filter(matches) : []
	);
	const visibleScales = $derived(
		filter === 'all' || filter === 'scale' ? SCALES.filter(matches) : []
	);
	const visibleChords = $derived(
		filter === 'all' || filter === 'chord' ? CHORDS.filter(matches) : []
	);
	const visibleProgressions = $derived(
		filter === 'all' || filter === 'progression' ? PROGRESSIONS.filter(matches) : []
	);
	const visibleCount = $derived(
		visibleIntervals.length +
			visibleScales.length +
			visibleChords.length +
			visibleProgressions.length
	);

	/** Chord names of a progression in the selected key, e.g. "C – F – G – C". */
	const progressionChordNames = (definition: ProgressionDefinition) =>
		progressionChords(definition)
			.map(({ degree, quality }) => {
				const name = midiToNoteName(rootMidi + degree, { octave: false });
				return quality === 'maj' ? name : quality === 'min' ? `${name}m` : `${name}°`;
			})
			.join(' – ');

	function playProgression(definition: ProgressionDefinition) {
		const voicing = voiceProgression(definition).map((chord) =>
			chord.map((offset) => rootMidi + offset)
		);
		play(progressionPattern(voicing, timing), `${definition.name} progression`);
	}

	/** Note names from the selected root, e.g. "C4 E4 G4". */
	const noteNames = (offsets: readonly number[]) =>
		offsets.map((offset) => midiToNoteName(rootMidi + offset)).join(' ');

	const chordModes: { id: ChordArrangement; label: string; aria: (name: string) => string }[] = [
		{ id: 'harmonic', label: 'Together', aria: (name) => `Play ${name} chord together` },
		{ id: 'arpeggio-up', label: 'Arpeggio up', aria: (name) => `Play ${name} arpeggio up` },
		{ id: 'arpeggio-down', label: 'Arpeggio down', aria: (name) => `Play ${name} arpeggio down` }
	];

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
	description="Listen to every interval, scale, chord, and progression used in the exercises."
/>

<p class="text-sm text-muted">
	Every structure the exercises use, with its formula and an example from the root you choose.
	Listening here is never recorded as training. Sound problems?
	<a href={resolve('/library/audio-check')}>Run the audio check</a>.
</p>

<section
	aria-label="Playback controls"
	class="card sticky top-0 z-10 mt-6 flex flex-wrap items-end gap-4 p-4 sm:top-18"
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
		Tempo
		<select bind:value={tempoBpm}>
			{#each TEMPOS as bpm (bpm)}
				<option value={bpm}>{bpm} BPM</option>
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
				Ready · {tempoBpm} BPM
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

<div class="mt-6 flex flex-wrap items-end justify-between gap-3">
	<div role="group" aria-label="Category" class="flex flex-wrap gap-1">
		{#each filters as item (item.id)}
			<button
				type="button"
				class={[
					'rounded-full px-3 py-1 text-sm',
					filter === item.id
						? 'bg-accent-soft font-semibold text-fg'
						: 'text-muted hover:bg-surface-muted hover:text-fg'
				]}
				aria-pressed={filter === item.id}
				onclick={() => (filter = item.id)}
			>
				{item.label}
			</button>
		{/each}
	</div>
	<label class="flex flex-col gap-1 text-sm">
		Search
		<input type="search" bind:value={query} placeholder="Name, symbol, or alias" />
	</label>
</div>
<p class="mt-2 text-sm text-muted" aria-live="polite" data-testid="library-count">
	{visibleCount === 0 ? 'Nothing matches this search.' : `${visibleCount} shown`}
</p>

{#if visibleIntervals.length > 0}
	<section aria-labelledby="intervals-heading" class="mt-8">
		<h2 id="intervals-heading" class="text-xl font-semibold">Intervals</h2>
		<ul class="card mt-3 divide-y divide-border">
			{#each visibleIntervals as interval (interval.id)}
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
						<p class="text-xs text-muted">
							Ascending from {rootName}:
							<span class="font-mono">{noteNames([0, interval.semitones])}</span>
							{#if interval.aliases.length > 0}· Also called {interval.aliases.join(', ')}{/if}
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
										intervalPattern(rootMidi, interval.semitones, mode.id, timing),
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
{/if}

{#if visibleScales.length > 0}
	<section aria-labelledby="scales-heading" class="mt-8">
		<h2 id="scales-heading" class="text-xl font-semibold">Scales</h2>
		<p class="mt-1 text-sm text-muted">
			Scales are played over one octave, including the upper tonic. Scales with fewer notes are also
			recognisable by their note count.
		</p>
		<ul class="card mt-3 divide-y divide-border">
			{#each visibleScales as scale (scale.id)}
				<li class="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="scale">
					<div class="min-w-0">
						<p class="font-medium">{scale.name}</p>
						<p class="text-sm text-muted">
							<span class="font-mono">{formatOffsets(scale.offsets)}</span> — {scale.description}
						</p>
						<p class="text-xs text-muted">
							From {rootName}: <span class="font-mono">{noteNames([...scale.offsets, 12])}</span>
							{#if scale.aliases.length > 0}· Also called {scale.aliases.join(', ')}{/if}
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
										scalePattern(rootMidi, scale.offsets, mode.id, timing),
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
{/if}

{#if visibleChords.length > 0}
	<section aria-labelledby="chords-heading" class="mt-8">
		<h2 id="chords-heading" class="text-xl font-semibold">Chords</h2>
		<p class="mt-1 text-sm text-muted">
			Root position, closed voicing: played together, or one note at a time as an arpeggio.
		</p>
		<ul class="card mt-3 divide-y divide-border">
			{#each visibleChords as chord (chord.id)}
				<li class="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="chord">
					<div class="min-w-0">
						<p class="font-medium">{chord.name}</p>
						<p class="text-sm text-muted">
							<span class="font-mono">{formatOffsets(chord.offsets)}</span> — {chord.description}
						</p>
						<p class="text-xs text-muted">
							On {rootName}: <span class="font-mono">{noteNames(chord.offsets)}</span>
							{#if chord.aliases.length > 0}· Also written {chord.aliases.join(', ')}{/if}
						</p>
					</div>
					<div class="flex flex-wrap gap-2">
						{#each chordModes as mode (mode.id)}
							<button
								type="button"
								class="btn btn-secondary"
								aria-label={mode.aria(chord.name)}
								onclick={() =>
									play(
										chordPattern(rootMidi, chord.offsets, timing, mode.id),
										mode.id === 'harmonic'
											? `${chord.name} chord`
											: `${chord.name} (${mode.label.toLowerCase()})`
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
{/if}

{#if visibleProgressions.length > 0}
	<section aria-labelledby="progressions-heading" class="mt-8">
		<h2 id="progressions-heading" class="text-xl font-semibold">Progressions</h2>
		<p class="mt-1 text-sm text-muted">
			Roman numerals name each chord by its place in the key, so a progression sounds the same in
			every key. Played as block chords with a bass note and smooth voice leading, in the key of the
			root note above.
		</p>
		<ul class="card mt-3 divide-y divide-border">
			{#each visibleProgressions as progression (progression.id)}
				<li class="flex flex-wrap items-center justify-between gap-3 p-3" data-testid="progression">
					<div class="min-w-0">
						<p class="font-medium">
							{progression.name}
							<span class="ml-1 text-sm text-muted">{progression.key} key</span>
						</p>
						<p class="text-sm text-muted">{progression.description}</p>
						<p class="text-xs text-muted">
							In {midiToNoteName(rootMidi, { octave: false })}{progression.key === 'minor'
								? ' minor'
								: ' major'}: <span class="font-mono">{progressionChordNames(progression)}</span>
							{#if progression.aliases.length > 0}· Also called {progression.aliases.join(
									', '
								)}{/if}
						</p>
					</div>
					<button
						type="button"
						class="btn btn-secondary"
						aria-label={`Play ${progression.name} progression`}
						onclick={() => playProgression(progression)}
					>
						Play
					</button>
				</li>
			{/each}
		</ul>
	</section>
{/if}
