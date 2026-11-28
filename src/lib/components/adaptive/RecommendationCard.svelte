<!--
	Recommended practice (AG-039): what to practise next and why, with the evidence behind it.
	Starting creates an adaptive session through the ordinary sessions API.
-->
<script lang="ts">
	import StartSessionButton from '#lib/components/training/StartSessionButton.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { RecommendationDto } from '#lib/contracts/recommendations.js';

	let { recommendation }: { recommendation: RecommendationDto } = $props();

	const kindLabel = $derived.by(() => {
		const r = recommendation.recommendation;
		if (r.kind === 'confusion') return 'Frequent confusion';
		if (r.kind === 'weakness') return 'Low accuracy';
		return r.reason === 'no-weakness' ? 'No weak spot found' : 'Not enough evidence yet';
	});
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
				Recommended practice · {kindLabel}
			</p>
			<h2 id="recommendation-heading" class="mt-0.5 text-lg font-semibold">
				{recommendation.text.title}
			</h2>
			<p class="mt-1 text-sm text-muted" data-testid="recommendation-reason">
				{recommendation.text.reason}
			</p>
			<div class="mt-3 flex flex-wrap items-center gap-3">
				<StartSessionButton config={recommendation.config} label={recommendation.text.action} />
				<span class="text-xs text-muted">
					Based on your last {recommendation.windowDays} days. Adaptive sessions save answers like any
					practice.
				</span>
			</div>
		</div>
	</div>
</section>
