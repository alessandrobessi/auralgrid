<script lang="ts">
	import { resolve } from '$app/paths';
	import StartSessionButton from '#lib/components/training/StartSessionButton.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { MASTERY_LABELS, MASTERY_RULES, type MasteryState } from '#lib/core/adaptive/mastery.js';
	import { structureLabel } from '#lib/core/exercises/describe.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const progress = $derived(data.progress);

	const stateStyle: Record<MasteryState, string> = {
		unassessed: 'border-border text-muted',
		exploring: 'border-border text-muted',
		developing: 'border-[color-mix(in_srgb,var(--ag-danger)_45%,var(--ag-border))] text-fg',
		proficient: 'border-accent text-fg',
		mastered: 'border-accent bg-accent text-accent-fg'
	};
	const insufficient = (state: MasteryState) => state === 'unassessed' || state === 'exploring';
</script>

<PageHeader
	title="Progress"
	description="Skill states and internal grades, from your own answers. Every exercise stays open to you."
/>

<p class="card p-4 text-sm text-muted" data-testid="progress-disclaimer">
	These are AuralGrid's own initial rules ({progress.rulesVersion}, {progress.gradesVersion}), not
	music qualifications or validated tests. States use the last {progress.windowDays} days of practice
	with the same answers and playback; weekly assessments count only toward grades.
</p>

<section aria-labelledby="grades-heading" class="mt-8">
	<h2 id="grades-heading" class="text-lg font-semibold">Internal grades</h2>
	<ol class="mt-3 grid gap-4 lg:grid-cols-3">
		{#each progress.grades as item (item.grade.id)}
			<li class="card flex flex-col gap-3 p-4" data-grade={item.grade.id}>
				<div class="flex items-start justify-between gap-3">
					<div>
						<h3 class="font-semibold">{item.grade.name}</h3>
						<p class="text-sm text-muted">{item.grade.description}</p>
					</div>
					<span class="icon-chip"><Icon name="trophy" /></span>
				</div>
				<div>
					<p class="text-sm font-medium" data-testid="grade-status">
						{item.achieved ? 'Achieved' : `${item.met} of ${item.total} requirements met`}
					</p>
					<div
						class="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-muted"
						role="progressbar"
						aria-label={`${item.grade.name} requirements met`}
						aria-valuemin={0}
						aria-valuemax={item.total}
						aria-valuenow={item.met}
					>
						<div class="h-full bg-accent" style:width={`${(item.met / item.total) * 100}%`}></div>
					</div>
				</div>
				<ul class="space-y-1.5 text-sm">
					{#each item.requirements as requirement, index (index)}
						<li class="flex gap-2">
							<span aria-hidden="true" class={requirement.met ? 'text-accent' : 'text-muted'}>
								{requirement.met ? '✓' : '○'}
							</span>
							<span class={requirement.met ? '' : 'text-muted'}>
								<span class="sr-only">{requirement.met ? 'Met:' : 'Not yet:'}</span>
								{requirement.text}
							</span>
						</li>
					{/each}
				</ul>
			</li>
		{/each}
	</ol>
	<p class="mt-3 text-xs text-muted">
		{progress.unavailableGrades.join(', ')}: not available yet. They need exercise types AuralGrid
		does not have, so they are not shown as goals.
	</p>
</section>

<section aria-labelledby="skills-heading" class="mt-10">
	<h2 id="skills-heading" class="text-lg font-semibold">Skills</h2>
	<p class="text-xs text-muted">
		Unassessed: no answers. Exploring: fewer than {MASTERY_RULES.minAttemptsForJudgement} answers, too
		few to judge. Developing: estimate below {MASTERY_RULES.proficientMean * 100}%. Proficient: {MASTERY_RULES.proficientMean *
			100}% or more. Mastered: at least {MASTERY_RULES.masteredAttempts} answers, an estimate of {MASTERY_RULES.masteredMean *
			100}% or more, and {MASTERY_RULES.recentAccuracy * 100}% correct on the latest {MASTERY_RULES.recentAttempts}.
		The estimate is a smoothed accuracy, (correct + 1) / (answers + 2), shown with ±1 standard
		deviation.
	</p>
	<div class="mt-3 space-y-4">
		{#each progress.contexts as group (group.key)}
			<div class="card min-w-0 p-4" data-context={group.key}>
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h3 class="font-semibold">{group.label}</h3>
						<p class="text-xs text-muted">
							{group.attempts} answers in the last {progress.windowDays} days
						</p>
					</div>
					<StartSessionButton
						config={group.practiceConfig}
						label="Practise"
						ariaLabel={`Practise ${group.label} (adaptive)`}
						variant="secondary"
					/>
				</div>
				<!-- Scrollable on small screens: focusable so keyboard users can scroll it (WCAG 2.1.1). -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<div class="mt-3 overflow-x-auto" role="region" aria-label="Skills table" tabindex="0">
					<table class="w-full text-sm">
						<thead class="text-left text-xs text-muted">
							<tr>
								<th scope="col" class="py-1 pr-3 font-medium">Structure</th>
								<th scope="col" class="py-1 pr-3 font-medium">State</th>
								<th scope="col" class="py-1 pr-3 text-right font-medium">Estimate</th>
								<th scope="col" class="hidden py-1 font-medium sm:table-cell">
									Evidence and next step
								</th>
							</tr>
						</thead>
						<tbody>
							{#each group.skills as skill (skill.estimate.target)}
								<tr
									class="border-t border-border"
									data-skill={skill.estimate.target}
									data-state={skill.state}
								>
									<th scope="row" class="py-2 pr-3 text-left font-normal">
										{structureLabel(group.context.category, skill.estimate.target)}
									</th>
									<td class="py-2 pr-3">
										<span
											class={[
												'inline-block rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
												stateStyle[skill.state]
											]}
										>
											{MASTERY_LABELS[skill.state]}
										</span>
									</td>
									<td class="py-2 pr-3 text-right font-mono whitespace-nowrap">
										{#if insufficient(skill.state)}
											<span class="text-xs text-muted">Not enough evidence</span>
										{:else}
											{Math.round(skill.estimate.mean * 100)}%
											<span class="text-xs text-muted">
												± {Math.round(skill.estimate.sd * 100)}
											</span>
										{/if}
									</td>
									<td class="hidden py-2 text-xs text-muted sm:table-cell">
										{skill.because}
										{#if skill.next}<span class="block">{skill.next}</span>{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</div>
		{/each}
	</div>
	<p class="mt-4 text-sm">
		<a href={resolve('/train')}>All exercises and presets</a> are always available, whatever your state
		or grade.
	</p>
</section>
