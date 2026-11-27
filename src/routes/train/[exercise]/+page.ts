import { error } from '@sveltejs/kit';
import { getExercise } from '#lib/core/exercises/registry.js';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params, url }) => {
	const definition = getExercise(params.exercise);
	if (!definition) error(404, 'Exercise not found');
	return { exerciseId: definition.id, presetId: url.searchParams.get('preset') };
};
