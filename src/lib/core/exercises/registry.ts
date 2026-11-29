/**
 * Registry of available exercises. The training UI and server services work with any entry, so
 * adding an exercise does not require changes to the training workflow.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { validateCommonConfig, type ValidationOptions } from './common.js';
import { chordExercise } from './chord.js';
import { intervalExercise } from './interval.js';
import { progressionExercise } from './progression.js';
import { scaleExercise } from './scale.js';
import type { ExerciseConfig, ExerciseDefinition, GenerationContext } from './types.js';

// Stored with their concrete config types erased. Each definition validates the category and
// pool of a configuration before using it, so callers may pass any `ExerciseConfig`.
const definitions = [
	intervalExercise,
	scaleExercise,
	chordExercise,
	progressionExercise
] as unknown as readonly ExerciseDefinition[];

export function listExercises(): readonly ExerciseDefinition[] {
	return definitions;
}

export function getExercise(id: string): ExerciseDefinition | undefined {
	return definitions.find((definition) => definition.id === id);
}

/** All problems with a configuration (common + category-specific); empty means valid. */
export function validateExerciseConfig(
	config: ExerciseConfig,
	options: ValidationOptions = {}
): string[] {
	const definition = getExercise(config.exerciseId);
	if (!definition) return [`Unknown exercise ${config.exerciseId}`];
	const common = validateCommonConfig(config, definition, options);
	// Category checks assume a structurally sound configuration.
	return common.length > 0 ? common : definition.validate(config);
}

export function generateQuestion(config: ExerciseConfig, context: GenerationContext) {
	const definition = getExercise(config.exerciseId);
	if (!definition) throw new RangeError(`Unknown exercise ${config.exerciseId}`);
	return definition.generate(config, context);
}
