<!--
	Recommended practice (AG-039): what to practise next and why, with the evidence behind it.
	Starting creates an adaptive session through the ordinary sessions API.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { RecommendationDto } from '#lib/contracts/recommendations.js';
	import { createTrainingApi } from '#lib/training/api.js';

	let { recommendation }: { recommendation: RecommendationDto } = $props();

	// One idempotency key per page visit: a double click opens one session.
	const requestId = crypto.randomUUID();
	let starting = $state(false);
	let message = $state<string | null>(null);

	const kindLabel = {
		confusion: 'Frequent confusion',
		weakness: 'Low accuracy',
		explore: 'Not enough evidence yet'
	} as const;

	async function start() {
		starting = true;
		message = null;
		try {
			const session = await createTrainingApi().createSession(requestId, recommendation.config);
			await goto(resolve('/sessions/[id]', { id: session.id }));
		} catch {
			message = 'The session could not be started. Try again.';
		} finally {
			starting = false;
		}
	}
</script>

<section
	class="card relative overflow-hidden p-5"
	aria-labelledby="recommendation-heading"
	data-testid="recommendation"
	data-kind={recommendation.recommendation.kind}
>
	<div class="flex items-start gap-3">
		<span class="icon-chip"><Icon name="target" /></span>
		<div class="min-w-0 flex-1">
			<p class="eyebrow">
				Recommended practice · {kindLabel[recommendation.recommendation.kind]}
			</p>
			<h2 id="recommendation-heading" class="mt-0.5 text-lg font-semibold">
				{recommendation.text.title}
			</h2>
			<p class="mt-1 text-sm text-muted" data-testid="recommendation-reason">
				{recommendation.text.reason}
			</p>
			<div class="mt-3 flex flex-wrap items-center gap-3">
				<button type="button" class="btn btn-primary" disabled={starting} onclick={start}>
					<Icon name="play" />
					{starting ? 'Starting…' : recommendation.text.action}
				</button>
				<span class="text-xs text-muted">
					Based on your last {recommendation.windowDays} days. Adaptive sessions save answers like any
					practice.
				</span>
			</div>
			{#if message}<p role="alert" class="mt-2 text-sm text-danger">{message}</p>{/if}
		</div>
	</div>
</section>
