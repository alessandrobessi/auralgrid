<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { configFromPreset, presetsFor, type Preset } from '#lib/core/exercises/presets.js';
	import { validateExerciseConfig } from '#lib/core/exercises/registry.js';
	import {
		QUESTION_COUNT_CHOICES,
		type ExerciseConfig,
		type QuestionCount,
		type ExerciseDefinition
	} from '#lib/core/exercises/types.js';
	import {
		DEFAULT_ROOT_MAX_MIDI,
		DEFAULT_ROOT_MIN_MIDI,
		midiToNoteName
	} from '#lib/core/music/midi.js';
	import { TEMPO_MAX_BPM, TEMPO_MIN_BPM } from '#lib/core/music/patterns.js';
	import { createTrainingApi } from '#lib/training/api.js';

	interface Props {
		definition: ExerciseDefinition;
		initialPresetId?: string | null;
		/** The user's preferred session length (Settings). */
		defaultQuestionCount?: QuestionCount;
	}

	let { definition, initialPresetId = null, defaultQuestionCount = 20 }: Props = $props();

	const presets = $derived(presetsFor(definition.id));
	/** Selectable root notes: C1 (24) to C7 (96), within the instrument's playable range. */
	const rootChoices = Array.from({ length: 96 - 24 + 1 }, (_, i) => 24 + i);

	function initialConfig(): ExerciseConfig {
		const list = presetsFor(definition.id);
		const preset = list.find((p) => p.id === initialPresetId) ?? list[0];
		if (preset) return configFromPreset(preset, defaultQuestionCount);
		return {
			exerciseId: definition.id,
			category: definition.category,
			playback: definition.defaultPlayback,
			answerPool: definition.structures.map((s) => s.id),
			rootMinMidi: DEFAULT_ROOT_MIN_MIDI,
			rootMaxMidi: DEFAULT_ROOT_MAX_MIDI,
			rootMode: 'random',
			instrument: 'synth',
			tempoBpm: 100,
			questionCount: defaultQuestionCount,
			mode: 'practice'
		} as ExerciseConfig;
	}

	let config = $state<ExerciseConfig>(initialConfig());
	let fixedRoot = $state(60);
	let submitting = $state(false);
	let submitError = $state<string | null>(null);
	let requestKey = '';
	let requestId = '';

	const selectedPresetId = $derived(config.presetId?.split('@')[0] ?? 'custom');
	const effectiveConfig = $derived<ExerciseConfig>(
		config.rootMode === 'fixed'
			? { ...config, fixedRootMidi: fixedRoot }
			: { ...config, fixedRootMidi: undefined }
	);
	const problems = $derived(validateExerciseConfig(withoutUndefined(effectiveConfig)));

	function withoutUndefined(value: ExerciseConfig): ExerciseConfig {
		return Object.fromEntries(
			Object.entries(value).filter(([, v]) => v !== undefined)
		) as ExerciseConfig;
	}

	function choosePreset(id: string) {
		const preset: Preset | undefined = presets.find((p) => p.id === id);
		if (!preset) {
			config.presetId = undefined;
			return;
		}
		const fromPreset = configFromPreset(preset);
		config.answerPool = fromPreset.answerPool;
		config.playback = fromPreset.playback;
		config.presetId = fromPreset.presetId;
	}

	/** Any manual change to the pool or playback makes this a custom configuration. */
	function markCustom() {
		config.presetId = undefined;
	}

	function togglePool(id: string, checked: boolean) {
		const selected = checked
			? [...config.answerPool, id]
			: config.answerPool.filter((existing) => existing !== id);
		config.answerPool = definition.structures.map((s) => s.id).filter((s) => selected.includes(s));
		markCustom();
	}

	async function start(event: SubmitEvent) {
		event.preventDefault();
		if (problems.length > 0 || submitting) return;
		const body = withoutUndefined($state.snapshot<ExerciseConfig>(effectiveConfig));
		// Reuse the request ID for retries of the same configuration (idempotent creation).
		const key = JSON.stringify(body);
		if (key !== requestKey) {
			requestKey = key;
			requestId = crypto.randomUUID();
		}
		submitting = true;
		submitError = null;
		try {
			const session = await createTrainingApi().createSession(requestId, body);
			await goto(resolve('/sessions/[id]', { id: session.id }));
		} catch {
			submitError = 'The session could not be started. Check your connection and try again.';
			submitting = false;
		}
	}
</script>

<form onsubmit={start} class="space-y-6" novalidate>
	{#if presets.length > 0}
		<fieldset class="card p-4">
			<legend class="px-1 font-semibold">Preset</legend>
			<p class="text-sm text-muted">Presets work without changing any other setting.</p>
			<div class="mt-3 grid gap-2 sm:grid-cols-2">
				{#each presets as preset (preset.id)}
					<label
						class="flex cursor-pointer gap-2 rounded-md border border-border p-3 has-checked:border-accent"
					>
						<input
							class="mt-1"
							type="radio"
							name="preset"
							value={preset.id}
							checked={selectedPresetId === preset.id}
							onchange={() => choosePreset(preset.id)}
						/>
						<span>
							<span class="block font-medium">{preset.name}</span>
							<span class="block text-sm font-normal text-muted">{preset.description}</span>
						</span>
					</label>
				{/each}
				<label
					class="flex cursor-pointer gap-2 rounded-md border border-border p-3 has-checked:border-accent"
				>
					<input
						class="mt-1"
						type="radio"
						name="preset"
						value="custom"
						checked={selectedPresetId === 'custom'}
						onchange={() => choosePreset('custom')}
					/>
					<span>
						<span class="block font-medium">Custom</span>
						<span class="block text-sm font-normal text-muted">
							Choose your own answers and playback below.
						</span>
					</span>
				</label>
			</div>
		</fieldset>
	{/if}

	<fieldset class="card p-4">
		<legend class="px-1 font-semibold">Answers</legend>
		<p class="text-sm text-muted">Select at least two. Each question uses one of these.</p>
		<div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
			{#each definition.structures as structure (structure.id)}
				<label class="flex items-center gap-2 font-normal">
					<input
						type="checkbox"
						checked={config.answerPool.includes(structure.id)}
						onchange={(e) => togglePool(structure.id, e.currentTarget.checked)}
					/>
					{structure.label}
				</label>
			{/each}
		</div>
	</fieldset>

	<fieldset class="card p-4">
		<legend class="px-1 font-semibold">Playback</legend>
		<div class="mt-1 grid gap-2 sm:grid-cols-2">
			{#each definition.playbackModes as mode (mode.id)}
				<label class="flex gap-2 font-normal">
					<input
						class="mt-1"
						type="radio"
						name="playback"
						value={mode.id}
						checked={config.playback === mode.id}
						onchange={() => {
							config.playback = mode.id;
							markCustom();
						}}
					/>
					<span>
						<span class="block font-medium">{mode.label}</span>
						<span class="block text-sm text-muted">{mode.description}</span>
					</span>
				</label>
			{/each}
		</div>
	</fieldset>

	<fieldset class="card p-4">
		<legend class="px-1 font-semibold">Session</legend>
		<div class="grid gap-4 sm:grid-cols-3">
			<label class="flex flex-col gap-1 text-sm">
				Questions
				<select
					value={config.questionCount === null ? 'unlimited' : String(config.questionCount)}
					onchange={(e) => {
						const value = e.currentTarget.value;
						config.questionCount = value === 'unlimited' ? null : Number(value);
					}}
				>
					{#each QUESTION_COUNT_CHOICES as count (String(count))}
						<option value={count === null ? 'unlimited' : String(count)}>
							{count === null ? 'Unlimited (finish manually)' : count}
						</option>
					{/each}
				</select>
			</label>
			<label class="flex flex-col gap-1 text-sm">
				Tempo (BPM)
				<input
					type="number"
					min={TEMPO_MIN_BPM}
					max={TEMPO_MAX_BPM}
					step="1"
					bind:value={config.tempoBpm}
				/>
				<span class="text-xs text-muted">{TEMPO_MIN_BPM}–{TEMPO_MAX_BPM}; one note per beat.</span>
			</label>
			<label class="flex flex-col gap-1 text-sm">
				Instrument
				<select bind:value={config.instrument}>
					<option value="synth">Synthesizer</option>
				</select>
			</label>
		</div>
		<label class="mt-4 flex items-start gap-2 font-normal">
			<input
				type="checkbox"
				class="mt-1"
				checked={config.mode === 'adaptive'}
				onchange={(e) => (config.mode = e.currentTarget.checked ? 'adaptive' : 'practice')}
			/>
			<span>
				<span class="font-medium">Adaptive</span>
				<span class="block text-sm text-muted">
					Asks the answers you find harder, or have practised less, more often (one question in four
					stays random). Based on your last 90 days with these same answers and playback.
				</span>
			</span>
		</label>
	</fieldset>

	<fieldset class="card p-4">
		<legend class="px-1 font-semibold">Starting note</legend>
		<p class="text-sm text-muted">
			Questions start on a random note in this range, or always on the same note. Every note of the
			question stays within the instrument's range.
		</p>
		<div class="mt-3 flex flex-wrap gap-4">
			<label class="flex items-center gap-2 font-normal">
				<input type="radio" name="root-mode" value="random" bind:group={config.rootMode} />
				Random
			</label>
			<label class="flex items-center gap-2 font-normal">
				<input type="radio" name="root-mode" value="fixed" bind:group={config.rootMode} />
				Fixed
			</label>
		</div>
		<div class="mt-3 grid gap-4 sm:grid-cols-3">
			{#if config.rootMode === 'random'}
				<label class="flex flex-col gap-1 text-sm">
					Lowest
					<select bind:value={config.rootMinMidi}>
						{#each rootChoices as midi (midi)}
							<option value={midi}>{midiToNoteName(midi)}</option>
						{/each}
					</select>
				</label>
				<label class="flex flex-col gap-1 text-sm">
					Highest
					<select bind:value={config.rootMaxMidi}>
						{#each rootChoices as midi (midi)}
							<option value={midi}>{midiToNoteName(midi)}</option>
						{/each}
					</select>
				</label>
			{:else}
				<label class="flex flex-col gap-1 text-sm">
					Starting note
					<select
						bind:value={fixedRoot}
						onchange={() => {
							config.rootMinMidi = Math.min(config.rootMinMidi, fixedRoot);
							config.rootMaxMidi = Math.max(config.rootMaxMidi, fixedRoot);
						}}
					>
						{#each rootChoices as midi (midi)}
							<option value={midi}>{midiToNoteName(midi)}</option>
						{/each}
					</select>
				</label>
			{/if}
		</div>
	</fieldset>

	{#if problems.length > 0}
		<div role="alert" class="rounded-lg border border-danger p-3 text-sm text-danger">
			<p class="font-medium">This configuration cannot start yet:</p>
			<ul class="mt-1 list-disc pl-5">
				{#each problems as problem (problem)}<li>{problem}</li>{/each}
			</ul>
		</div>
	{/if}

	<div class="flex flex-wrap items-center gap-3">
		<button type="submit" class="btn btn-primary" disabled={problems.length > 0 || submitting}>
			{submitting ? 'Starting…' : 'Start session'}
		</button>
		{#if submitError}<p role="alert" class="text-sm text-danger">{submitError}</p>{/if}
	</div>
</form>
