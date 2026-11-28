<script lang="ts">
	import { resolve } from '$app/paths';
	import RecommendationCard from '#lib/components/adaptive/RecommendationCard.svelte';
	import AssessmentCards from '#lib/components/assessments/AssessmentCards.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { presetsFor } from '#lib/core/exercises/presets.js';
	import { listExercises } from '#lib/core/exercises/registry.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const exercises = listExercises();
	const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
</script>

<PageHeader title="Train" description="Choose an exercise and a preset, or customize your own." />

{#if data.activeSessions.length > 0}
	<section aria-labelledby="resume-heading" class="mb-8">
		<h2 id="resume-heading" class="text-lg font-semibold">Continue where you left off</h2>
		<ul class="mt-3 space-y-2">
			{#each data.activeSessions as session (session.id)}
				<li class="card flex flex-wrap items-center justify-between gap-3 p-3">
					<span>
						<span class="font-medium">{session.exerciseName}</span>
						<span class="text-sm text-muted">
							· {session.answeredCount}{session.questionCount === null
								? ''
								: ` / ${session.questionCount}`} answered · started {dateTime.format(
								session.startedAt
							)}
						</span>
					</span>
					<a href={resolve('/sessions/[id]', { id: session.id })} class="btn btn-primary">Resume</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<div class="mb-8">
	<RecommendationCard recommendation={data.recommendation} />
</div>

<div class="space-y-8">
	{#each exercises as exercise (exercise.id)}
		<section aria-labelledby={`${exercise.id}-heading`}>
			<div class="flex flex-wrap items-baseline justify-between gap-2">
				<h2 id={`${exercise.id}-heading`} class="text-xl font-semibold">{exercise.name}</h2>
				<a href={resolve('/train/[exercise]', { exercise: exercise.id })}>Customize</a>
			</div>
			<p class="text-muted">{exercise.description}</p>
			<ul class="mt-3 grid gap-3 sm:grid-cols-2">
				{#each presetsFor(exercise.id) as preset (preset.id)}
					<li class="card card-interactive flex flex-col justify-between gap-3 p-4">
						<div>
							<h3 class="font-medium">{preset.name}</h3>
							<p class="text-sm text-muted">{preset.description}</p>
						</div>
						<!-- The path is resolved; only a query string is appended. -->
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						<a
							href={`${resolve('/train/[exercise]', { exercise: exercise.id })}?preset=${preset.id}`}
							class="btn btn-secondary self-start"
							aria-label={`Set up ${preset.name}`}
						>
							Set up
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>

<section aria-labelledby="assessments-heading" class="mt-10" id="assessments">
	<h2 id="assessments-heading" class="text-xl font-semibold">Weekly assessments</h2>
	<p class="text-muted">
		Fixed tests that stay the same every week, so your scores can be compared over time. Each
		question plays once and the score appears at the end. Your first completed run of each week is
		the weekly result.
	</p>
	<div class="mt-3">
		<AssessmentCards protocols={data.assessments.protocols} />
	</div>
</section>
