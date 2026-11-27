<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { SessionStatus, SessionSummary } from '#lib/contracts/api.js';
	import { accuracy as accuracyOf, formatPercent } from '#lib/core/analytics/stats.js';
	import { midiToNoteName } from '#lib/core/music/midi.js';
	import { createTrainingApi } from '#lib/training/api.js';

	interface Props {
		summary: SessionSummary;
	}

	let { summary }: Props = $props();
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
	<h1 id="summary-heading" class="mt-1 text-2xl font-semibold">Session summary</h1>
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
		<div class="rounded-lg border border-border bg-surface p-3">
			<dt class="text-xs text-muted">Score</dt>
			<dd class="font-mono text-xl" data-testid="summary-score">
				{session.correctCount} / {session.answeredCount}
			</dd>
		</div>
		<div class="rounded-lg border border-border bg-surface p-3">
			<dt class="text-xs text-muted">Accuracy</dt>
			<dd class="font-mono text-xl" data-testid="summary-accuracy">
				{formatPercent(summary.accuracy)}
			</dd>
		</div>
		<div class="rounded-lg border border-border bg-surface p-3">
			<dt class="text-xs text-muted">Median response</dt>
			<dd class="font-mono text-xl">{seconds(summary.medianResponseTimeMs)}</dd>
			<dd class="text-xs text-muted">{summary.responseTimeSamples} timed answers</dd>
		</div>
		<div class="rounded-lg border border-border bg-surface p-3">
			<dt class="text-xs text-muted">Active duration</dt>
			<dd class="font-mono text-xl">{seconds(session.activeDurationMs)}</dd>
			{#if session.activeDurationMs === null}
				<dd class="text-xs text-muted">Not measured yet</dd>
			{/if}
		</div>
	</dl>

	{#if summary.attempts.length > 0}
		<h2 class="mt-8 text-lg font-semibold">By {session.category}</h2>
		<div class="mt-2 overflow-x-auto rounded-lg border border-border bg-surface">
			<table class="w-full text-sm">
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
	{:else}
		<p class="mt-6 text-muted">No questions were answered in this session.</p>
	{/if}

	<div class="mt-8 flex flex-wrap gap-3">
		<button type="button" class="btn btn-primary" disabled={repeating} onclick={repeat}>
			Repeat this configuration
		</button>
		<a href={resolve('/train')} class="btn btn-secondary">Back to Train</a>
		<a href={resolve('/')} class="btn btn-secondary">Overview</a>
	</div>
	{#if repeatError}<p role="alert" class="mt-2 text-sm text-danger">{repeatError}</p>{/if}
</section>
