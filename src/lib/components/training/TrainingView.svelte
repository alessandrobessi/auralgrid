<script lang="ts">
	import { onMount } from 'svelte';
	import type { SessionState } from '#lib/contracts/api.js';
	import { loadBrowserAudioEngine } from '#lib/audio/browser.js';
	import { createTrainingApi } from '#lib/training/api.js';
	import { TrainingSession } from '#lib/training/training-session.svelte.js';

	interface Props {
		initial: SessionState;
		/** Initial volume (saved preference). */
		initialVolume: number;
		/** Called once the session has ended, so the page can show the summary. */
		oncomplete: () => void;
	}

	let { initial, initialVolume, oncomplete }: Props = $props();

	/** How often active time is saved while the page stays open. */
	const CHECKPOINT_INTERVAL_MS = 30_000;

	// The saved volume is the starting point; later changes come from the slider on this page.
	// svelte-ignore state_referenced_locally
	let volume = $state(initialVolume);
	const training = new TrainingSession({
		api: createTrainingApi(),
		loadEngine: loadBrowserAudioEngine,
		// svelte-ignore state_referenced_locally
		volume: initialVolume,
		visibility: {
			isVisible: () => document.visibilityState === 'visible',
			subscribe(listener) {
				const handler = () => listener(document.visibilityState === 'visible');
				document.addEventListener('visibilitychange', handler);
				return () => document.removeEventListener('visibilitychange', handler);
			}
		}
	});

	const session = $derived(training.session);
	const question = $derived(training.question);
	const result = $derived(training.result);
	const total = $derived(session?.questionCount ?? null);
	const incorrect = $derived(session ? session.answeredCount - session.correctCount : 0);

	onMount(() => {
		void training.start(initial);
		const interval = setInterval(() => void training.saveActivity(), CHECKPOINT_INTERVAL_MS);
		const onpagehide = () => void training.saveActivity({ keepalive: true });
		const oninput = () => training.noteInteraction();
		window.addEventListener('pagehide', onpagehide);
		window.addEventListener('pointerdown', oninput, { passive: true });
		window.addEventListener('keydown', oninput, { passive: true });
		return () => {
			clearInterval(interval);
			window.removeEventListener('pagehide', onpagehide);
			window.removeEventListener('pointerdown', oninput);
			window.removeEventListener('keydown', oninput);
			training.destroy();
		};
	});

	$effect(() => {
		if (training.phase === 'complete') oncomplete();
	});

	function onkeydown(event: KeyboardEvent) {
		if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
		const target = event.target instanceof HTMLElement ? event.target : null;
		if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
		const onControl = Boolean(target?.closest('button, a, summary, [role="button"]'));

		if (event.key === ' ' && !onControl) {
			event.preventDefault();
			void training.play();
		} else if (/^[1-9]$/.test(event.key) && question && training.canAnswer) {
			const option = question.options[Number(event.key) - 1];
			if (option) {
				event.preventDefault();
				void training.answer(option.id);
			}
		} else if (event.key === 'Enter' && !onControl && training.canAdvance) {
			event.preventDefault();
			void training.next();
		}
	}

	function optionState(id: string): 'correct' | 'wrong' | 'selected' | 'idle' {
		if (result) {
			if (id === result.correctAnswer) return 'correct';
			if (id === result.selectedAnswer) return 'wrong';
			return 'idle';
		}
		return training.selected === id ? 'selected' : 'idle';
	}
</script>

<svelte:window {onkeydown} />

{#if session}
	<section aria-labelledby="training-heading" class="mx-auto max-w-2xl">
		<div class="flex flex-wrap items-baseline justify-between gap-2">
			<h1 id="training-heading" class="text-sm font-semibold tracking-wide text-muted uppercase">
				{session.exerciseName}
			</h1>
			{#if question}
				<p class="font-mono text-sm text-muted" data-testid="progress">
					Question {question.sequence}{total === null ? '' : ` / ${total}`}
				</p>
			{/if}
		</div>
		{#if total !== null}
			<div
				class="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted"
				role="progressbar"
				aria-label="Answered questions"
				aria-valuemin={0}
				aria-valuemax={total}
				aria-valuenow={session.answeredCount}
			>
				<div
					class="h-full bg-accent transition-[width]"
					style:width={`${(session.answeredCount / total) * 100}%`}
				></div>
			</div>
		{/if}

		<div class="mt-6 rounded-lg border border-border bg-surface p-5">
			{#if training.phase === 'loading' || (training.phase === 'advancing' && !question)}
				<p class="text-muted">Loading question…</p>
			{:else if training.phase === 'error'}
				<p role="alert" class="text-danger">{training.message}</p>
				<button type="button" class="btn btn-secondary mt-3" onclick={() => location.reload()}>
					Reload
				</button>
			{:else if question}
				<p class="text-center text-xl font-medium">{question.prompt}</p>

				<div class="mt-5 flex flex-col items-center gap-2">
					<button
						type="button"
						class="btn btn-primary min-w-40"
						disabled={!training.canPlay}
						onclick={() => training.play()}
						aria-keyshortcuts="Space"
					>
						{#if training.phase === 'playing'}
							<span
								aria-hidden="true"
								class="size-2 rounded-full bg-current motion-safe:animate-pulse"
							></span>
							Playing…
						{:else if training.phase === 'ready'}
							▶ Play
						{:else}
							↻ Play again
						{/if}
					</button>
					<p class="text-sm text-muted">
						{#if training.phase === 'ready'}
							Listen first; answers unlock after the first playback.
						{:else}
							Replays: <span data-testid="replay-count">{training.replayCount}</span>
						{/if}
					</p>
					<label class="flex items-center gap-2 text-sm text-muted">
						Volume
						<input
							type="range"
							min="0"
							max="1"
							step="0.05"
							bind:value={volume}
							oninput={() => training.setVolume(volume)}
							class="w-28 accent-(--ag-accent)"
						/>
					</label>
				</div>

				<ul class="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Answers">
					{#each question.options as option, index (option.id)}
						{@const state = optionState(option.id)}
						<li>
							<button
								type="button"
								class={[
									'btn w-full justify-start border text-left',
									state === 'correct' && 'border-accent bg-accent-soft text-fg',
									state === 'wrong' && 'border-danger text-fg',
									state === 'selected' && 'border-accent text-fg',
									state === 'idle' && 'btn-secondary'
								]}
								disabled={!training.canAnswer}
								aria-keyshortcuts={index < 9 ? String(index + 1) : undefined}
								onclick={() => training.answer(option.id)}
							>
								<span class="font-mono text-xs text-muted">{index + 1}</span>
								<span class="flex-1">{option.label}</span>
								{#if state === 'correct'}<span class="text-sm">✓ Correct answer</span>{/if}
								{#if state === 'wrong'}<span class="text-sm text-danger">✗ Your answer</span>{/if}
							</button>
						</li>
					{/each}
				</ul>

				<div class="mt-5 min-h-16" role="status" aria-live="polite" data-testid="feedback">
					{#if training.phase === 'submitting'}
						<p class="text-muted">Saving your answer…</p>
					{:else if result}
						<p class={['font-semibold', result.isCorrect ? 'text-accent' : 'text-danger']}>
							{result.isCorrect ? 'Correct' : `Incorrect — the answer was ${result.correctLabel}`}
						</p>
						<p class="mt-1 text-sm text-muted">{result.explanation}</p>
					{:else}
						<p class="text-sm text-muted">Feedback appears after you answer.</p>
					{/if}
					{#if training.message}
						<p role="alert" class="mt-2 text-sm text-danger">{training.message}</p>
					{/if}
				</div>

				{#if result}
					<div class="mt-2 flex justify-end">
						<button
							type="button"
							class="btn btn-primary"
							disabled={!training.canAdvance}
							onclick={() => training.next()}
							aria-keyshortcuts="Enter"
						>
							{training.isLastQuestion ? 'See results' : 'Next question'}
						</button>
					</div>
				{/if}
			{/if}
		</div>

		<div class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
			<p class="text-muted" data-testid="score">
				Correct: <span class="font-mono text-fg">{session.correctCount}</span> · Incorrect:
				<span class="font-mono text-fg">{incorrect}</span>
			</p>
			<button
				type="button"
				class="btn btn-secondary"
				disabled={!training.canFinish}
				onclick={() => training.finish()}
			>
				Finish
			</button>
		</div>
		<p class="mt-4 text-xs text-muted">
			Keyboard: Space plays, 1–{Math.min(question?.options.length ?? 9, 9)} answer, Enter goes to the
			next question. Answers are saved immediately; you can leave and resume this session later.
		</p>
	</section>
{/if}
