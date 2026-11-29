<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { loadBrowserAudioEngine } from '#lib/audio/browser.js';
	import { PreviewPlayer } from '#lib/audio/preview-player.svelte.js';
	import type { SessionStatus, SessionSummary } from '#lib/contracts/api.js';
	import type { Settings } from '#lib/contracts/settings.js';
	import { accuracy as accuracyOf, formatPercent } from '#lib/core/analytics/stats.js';
	import { chanceLevel, getProtocol } from '#lib/core/assessments/protocols.js';
	import { describeConfig } from '#lib/core/exercises/describe.js';
	import { midiToNoteName } from '#lib/core/music/midi.js';
	import { formatDateTime, formatDuration } from '#lib/core/time/zoned.js';
	import { createTrainingApi } from '#lib/training/api.js';

	interface Props {
		summary: SessionSummary;
		settings: Pick<Settings, 'timezone' | 'volume'>;
	}

	let { summary, settings }: Props = $props();

	/** Historical replay uses the stored audio snapshot and never contacts the training API. */
	const player = new PreviewPlayer(loadBrowserAudioEngine);
	// svelte-ignore state_referenced_locally
	player.setVolume(settings.volume);
	onMount(() => () => player.stop());
	const session = $derived(summary.session);
	const missed = $derived(summary.attempts.filter((a) => !a.isCorrect));
	let repeating = $state(false);
	let repeatError = $state<string | null>(null);

	const statusText: Record<SessionStatus, { label: string; detail: string }> = {
		completed: { label: 'Completed', detail: 'All required questions were answered.' },
		incomplete: {
			label: 'Incomplete',
			detail: 'Finished early. The answered questions are saved and count as practice.'
		},
		abandoned: {
			label: 'Abandoned',
			detail: 'Finished without answers. It does not count as training activity.'
		},
		active: { label: 'Active', detail: 'This session is still in progress.' }
	};

	const protocol = $derived(
		session.assessmentProtocolId ? getProtocol(session.assessmentProtocolId) : undefined
	);
	const chance = $derived(protocol ? chanceLevel(protocol) : null);

	const seconds = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)} s`);

	async function repeat() {
		repeating = true;
		repeatError = null;
		try {
			const created = await createTrainingApi().createSession(crypto.randomUUID(), session.config);
			await goto(resolve('/sessions/[id]', { id: created.id }));
		} catch {
			repeatError = 'A new session could not be started. Try again.';
		} finally {
			repeating = false;
		}
	}
</script>

<section aria-labelledby="summary-heading" class="mx-auto max-w-2xl">
	<p class="text-sm font-semibold tracking-wide text-muted uppercase">{session.exerciseName}</p>
	<h1 id="summary-heading" class="mt-1 text-2xl font-semibold">
		{session.mode === 'assessment' ? 'Assessment results' : 'Session summary'}
	</h1>
	{#if session.assessmentProtocolId}
		<p class="mt-1 text-sm text-muted" data-testid="assessment-protocol">
			{protocol?.name ?? session.assessmentProtocolId} · protocol {session.assessmentProtocolId}
			{#if chance !== null}
				· guessing would score about {formatPercent(chance)}
			{/if}
			{#if session.status !== 'completed'}
				· ended early, so it is not part of the assessment trend
			{/if}
		</p>
	{/if}
	<p class="mt-2">
		<span
			class="rounded-full bg-surface-muted px-2 py-0.5 text-sm font-medium"
			data-testid="session-status"
		>
			{statusText[session.status].label}
		</span>
		<span class="ml-2 text-sm text-muted">{statusText[session.status].detail}</span>
	</p>

	<dl class="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
		<div class="card p-3">
			<dt class="text-xs text-muted">Score</dt>
			<dd class="font-mono text-xl" data-testid="summary-score">
				{session.correctCount} / {session.answeredCount}
			</dd>
		</div>
		<div class="card p-3">
			<dt class="text-xs text-muted">Accuracy</dt>
			<dd class="font-mono text-xl" data-testid="summary-accuracy">
				{formatPercent(summary.accuracy)}
			</dd>
		</div>
		<div class="card p-3">
			<dt class="text-xs text-muted">Median response</dt>
			<dd class="font-mono text-xl">{seconds(summary.medianResponseTimeMs)}</dd>
			<dd class="text-xs text-muted">{summary.responseTimeSamples} timed answers</dd>
		</div>
		<div class="card p-3">
			<dt class="text-xs text-muted">Active practice time</dt>
			<dd class="font-mono text-xl" data-testid="summary-duration">
				{formatDuration(session.activeDurationMs)}
			</dd>
			<dd class="text-xs text-muted">
				{session.activeDurationMs === null ? 'Not measured' : 'Estimate; idle time excluded'}
			</dd>
		</div>
	</dl>

	<p class="mt-3 text-sm text-muted">
		Started {formatDateTime(session.startedAt, settings.timezone)}
		{#if session.endedAt !== null}· Ended {formatDateTime(session.endedAt, settings.timezone)}{/if}
		· Times in {settings.timezone}
	</p>
	{#if summary.unansweredCount > 0}
		<p class="mt-2 text-sm text-muted" data-testid="unanswered-note">
			{summary.unansweredCount === 1
				? '1 question was'
				: `${summary.unansweredCount} questions were`}
			shown but not answered. Unanswered questions are not scored and do not count as wrong.
		</p>
	{/if}

	{#if summary.attempts.length > 0}
		<h2 class="mt-8 text-lg font-semibold">By {session.category}</h2>
		<!-- Scrollable on small screens: focusable so keyboard users can scroll it (WCAG 2.1.1). -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="card mt-2 overflow-x-auto" role="region" aria-label="Results table" tabindex="0">
			<table class="w-full text-sm" data-testid="by-target">
				<thead class="text-left text-muted">
					<tr>
						<th scope="col" class="p-2 font-medium">Answer</th>
						<th scope="col" class="p-2 text-right font-medium">Correct</th>
						<th scope="col" class="p-2 text-right font-medium">Asked</th>
						<th scope="col" class="p-2 text-right font-medium">Accuracy</th>
					</tr>
				</thead>
				<tbody>
					{#each summary.perTarget as row (row.id)}
						<tr class="border-t border-border">
							<th scope="row" class="p-2 text-left font-normal">{row.label}</th>
							<td class="p-2 text-right font-mono">{row.correct}</td>
							<td class="p-2 text-right font-mono">{row.attempts}</td>
							<td class="p-2 text-right font-mono">
								{formatPercent(accuracyOf(row.correct, row.attempts))}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<h2 class="mt-8 text-lg font-semibold">Missed questions</h2>
		{#if missed.length === 0}
			<p class="mt-2 text-muted">None — every answer was correct.</p>
		{:else}
			<ul class="mt-2 space-y-1 text-sm" data-testid="missed">
				{#each missed as attempt (attempt.sequence)}
					<li>
						<span class="font-mono text-muted">#{attempt.sequence}</span>
						<strong>{attempt.targetLabel}</strong>
						— you answered {attempt.selectedLabel}
						<span class="text-muted">
							({attempt.actualPlayback} from {midiToNoteName(attempt.rootMidi)})
						</span>
					</li>
				{/each}
			</ul>
		{/if}

		<h2 class="mt-8 text-lg font-semibold">All answers</h2>
		<p class="mt-1 text-sm text-muted">
			Replaying a question plays the stored audio again. It is not recorded as an attempt.
		</p>
		{#if player.status === 'error'}
			<p role="alert" class="mt-2 text-sm text-danger">
				{player.error}
				<button type="button" class="btn btn-secondary ml-2" onclick={() => player.retry()}>
					Retry
				</button>
			</p>
		{/if}
		<!-- Scrollable on small screens: focusable so keyboard users can scroll it (WCAG 2.1.1). -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			class="card mt-2 overflow-x-auto"
			role="region"
			aria-label="All answers table"
			tabindex="0"
		>
			<table class="w-full text-sm" data-testid="attempts-table">
				<thead class="text-left text-muted">
					<tr>
						<th scope="col" class="p-2 font-medium">#</th>
						<th scope="col" class="p-2 font-medium">Played</th>
						<th scope="col" class="p-2 font-medium">Your answer</th>
						<th scope="col" class="p-2 text-right font-medium">Time</th>
						<th scope="col" class="hidden p-2 text-right font-medium sm:table-cell">Replays</th>
						<th scope="col" class="p-2 font-medium"><span class="sr-only">Listen</span></th>
					</tr>
				</thead>
				<tbody>
					{#each summary.attempts as attempt (attempt.questionId)}
						{@const label = `question ${attempt.sequence}`}
						<tr class="border-t border-border align-top">
							<td class="p-2 font-mono text-muted">{attempt.sequence}</td>
							<td class="p-2">
								<strong>{attempt.targetLabel}</strong>
								<span class="block text-xs text-muted">
									{attempt.actualPlayback} from {midiToNoteName(attempt.rootMidi)}
								</span>
							</td>
							<td class="p-2">
								<span class={attempt.isCorrect ? 'text-accent' : 'text-danger'}>
									{attempt.isCorrect ? '✓' : '✗'}
								</span>
								{attempt.selectedLabel}
								{#if !attempt.isCorrect}
									<span class="hidden text-xs text-muted sm:block">{attempt.explanation}</span>
								{/if}
							</td>
							<td class="p-2 text-right font-mono whitespace-nowrap">
								{seconds(attempt.responseTimeMs)}
							</td>
							<td class="hidden p-2 text-right font-mono sm:table-cell">{attempt.replayCount}</td>
							<td class="p-2 text-right">
								<button
									type="button"
									class="btn btn-secondary px-2 py-1 text-xs"
									aria-label={`Listen to ${label}`}
									onclick={() => player.play(attempt.audio, label)}
								>
									{player.current === label && player.status !== 'idle' ? '■ Playing' : '▶ Listen'}
								</button>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else}
		<p class="mt-6 text-muted">No questions were answered in this session.</p>
	{/if}

	<h2 class="mt-8 text-lg font-semibold">Configuration</h2>
	<dl class="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
		{#each describeConfig(session.config) as line (line.label)}
			<dt class="text-muted">{line.label}</dt>
			<dd>{line.value}</dd>
		{/each}
	</dl>

	<div class="mt-8 flex flex-wrap gap-3">
		{#if session.mode === 'practice'}
			<button type="button" class="btn btn-primary" disabled={repeating} onclick={repeat}>
				Repeat this configuration
			</button>
		{:else}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
			<a href={`${resolve('/train')}#assessments`} class="btn btn-primary">Assessments</a>
		{/if}
		<a href={resolve('/train')} class="btn btn-secondary">Back to Train</a>
		<a href={resolve('/')} class="btn btn-secondary">Overview</a>
	</div>
	{#if repeatError}<p role="alert" class="mt-2 text-sm text-danger">{repeatError}</p>{/if}
</section>
