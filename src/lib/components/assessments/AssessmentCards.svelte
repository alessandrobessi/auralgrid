<!--
	Weekly assessment cards (AG-034, AG-035): one per protocol, with this week's result and a Start
	or Resume action. Starting uses a request ID per page visit, so a double click opens one run.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { ProtocolOverview } from '#lib/contracts/assessments.js';
	import { formatPercent } from '#lib/core/analytics/stats.js';
	import { createTrainingApi, ApiError } from '#lib/training/api.js';

	interface Props {
		protocols: ProtocolOverview[];
		/** Compact cards for the dashboard. */
		compact?: boolean;
	}

	let { protocols, compact = false }: Props = $props();

	const api = createTrainingApi();
	// Not rendered state: one idempotency key per protocol for this page visit.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const requestIds = new Map<string, string>();
	let starting = $state<string | null>(null);
	let message = $state<string | null>(null);

	async function start(protocolId: string) {
		if (starting) return;
		starting = protocolId;
		message = null;
		let requestId = requestIds.get(protocolId);
		if (!requestId) requestIds.set(protocolId, (requestId = crypto.randomUUID()));
		try {
			const session = await api.createAssessment(requestId, protocolId);
			await goto(resolve('/sessions/[id]', { id: session.id }));
		} catch (error) {
			message =
				error instanceof ApiError && error.reference
					? `The assessment could not be started. Try again. (Reference ${error.reference})`
					: 'The assessment could not be started. Try again.';
		} finally {
			starting = null;
		}
	}
</script>

<ul class={['grid gap-3', compact ? 'sm:grid-cols-3' : 'md:grid-cols-3']}>
	{#each protocols as protocol (protocol.id)}
		<li class="card flex flex-col justify-between gap-3 p-4" data-protocol={protocol.id}>
			<div>
				<h3 class="font-semibold">{protocol.name}</h3>
				{#if !compact}
					<p class="text-sm text-muted">{protocol.description}</p>
					<p class="mt-1 text-xs text-muted">
						{protocol.items} questions · {protocol.options} answers · one play each · chance {formatPercent(
							protocol.chance
						)}
					</p>
				{/if}
				<p class="mt-2 text-sm" data-testid="assessment-week">
					{#if protocol.thisWeek}
						<span class="font-semibold">
							This week: {formatPercent(protocol.thisWeek.accuracy)}
						</span>
						<span class="text-muted">
							({protocol.thisWeek.run.correct}/{protocol.thisWeek.run.attempts}{protocol.thisWeek
								.otherRuns.length > 0
								? `; ${protocol.thisWeek.otherRuns.length} more this week`
								: ''})
						</span>
					{:else}
						<span class="text-muted">Not taken this week</span>
					{/if}
				</p>
			</div>
			{#if protocol.activeSessionId}
				<a
					class="btn btn-primary self-start"
					href={resolve('/sessions/[id]', { id: protocol.activeSessionId })}
					aria-label={`Resume ${protocol.name}`}
				>
					Resume
				</a>
			{:else}
				<button
					type="button"
					class={['btn self-start', protocol.thisWeek ? 'btn-secondary' : 'btn-primary']}
					disabled={starting !== null}
					onclick={() => start(protocol.id)}
					aria-label={`Start ${protocol.name}`}
				>
					{starting === protocol.id ? 'Starting…' : protocol.thisWeek ? 'Take again' : 'Start'}
				</button>
			{/if}
		</li>
	{/each}
</ul>
{#if message}<p role="alert" class="mt-2 text-sm text-danger">{message}</p>{/if}
