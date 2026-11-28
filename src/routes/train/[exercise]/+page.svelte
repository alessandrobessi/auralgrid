<script lang="ts">
	import { resolve } from '$app/paths';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import ExerciseConfigForm from '#lib/components/training/ExerciseConfigForm.svelte';
	import { getExercise } from '#lib/core/exercises/registry.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const definition = $derived(getExercise(data.exerciseId)!);
</script>

<p class="mb-2 text-sm"><a href={resolve('/train')}>← All exercises</a></p>
<PageHeader title={definition.name} description={definition.description} />

{#key `${data.exerciseId}:${data.presetId}`}
	<ExerciseConfigForm
		{definition}
		initialPresetId={data.presetId}
		defaultQuestionCount={data.settings.defaultQuestionCount}
	/>
{/key}
