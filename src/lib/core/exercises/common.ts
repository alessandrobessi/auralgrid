/**
 * Validation and helpers shared by all exercise definitions.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { eligibleRoots } from '../music/midi.js';
import { TEMPO_MAX_BPM, TEMPO_MIN_BPM } from '../music/patterns.js';
import { pick, type Rng } from '../random.js';
import type { AnswerOption, ExerciseConfig, ExerciseDefinition, StructureId } from './types.js';

/** Notes the synthesized instrument plays (A0–C8); patterns must stay inside. */
export const PLAYABLE_MIN_MIDI = 21;
export const PLAYABLE_MAX_MIDI = 108;
export const MIN_ANSWER_OPTIONS = 2;

export interface ValidationOptions {
	/** Assessment configurations come from protocols, never from a client request. */
	allowAssessment?: boolean;
}

/** Checks that apply to every category. Returns problems (empty = valid). */
export function validateCommonConfig(
	config: ExerciseConfig,
	definition: ExerciseDefinition,
	options: ValidationOptions = {}
): string[] {
	const problems: string[] = [];
	if (config.exerciseId !== definition.id) {
		problems.push(`exerciseId must be ${definition.id}`);
	}
	if (config.category !== definition.category) {
		problems.push(`category must be ${definition.category}`);
	}

	const known = new Set(definition.structures.map((s) => s.id));
	const pool = new Set(config.answerPool);
	if (pool.size !== config.answerPool.length) problems.push('answerPool contains duplicates');
	const unknown = config.answerPool.filter((id) => !known.has(id));
	if (unknown.length > 0)
		problems.push(`answerPool has unsupported options: ${unknown.join(', ')}`);
	if (pool.size < MIN_ANSWER_OPTIONS) {
		problems.push(`answerPool needs at least ${MIN_ANSWER_OPTIONS} distinct options`);
	}

	if (!definition.playbackModes.some((mode) => mode.id === config.playback)) {
		problems.push(`playback "${config.playback}" is not supported by ${definition.name}`);
	}

	const { rootMinMidi: min, rootMaxMidi: max } = config;
	const inRange = (n: number) =>
		Number.isInteger(n) && n >= PLAYABLE_MIN_MIDI && n <= PLAYABLE_MAX_MIDI;
	if (!inRange(min) || !inRange(max)) {
		problems.push(`root range must be within MIDI ${PLAYABLE_MIN_MIDI}–${PLAYABLE_MAX_MIDI}`);
	} else if (min > max) {
		problems.push('rootMinMidi must not exceed rootMaxMidi');
	}
	if (config.rootMode === 'fixed') {
		const fixed = config.fixedRootMidi;
		if (fixed === undefined || !Number.isInteger(fixed) || fixed < min || fixed > max) {
			problems.push('fixedRootMidi is required for a fixed root and must be inside the root range');
		}
	} else if (config.fixedRootMidi !== undefined) {
		problems.push('fixedRootMidi is only allowed with a fixed root');
	}

	if (config.instrument !== 'synth') problems.push('only the synthesized instrument is available');
	if (
		!Number.isFinite(config.tempoBpm) ||
		config.tempoBpm < TEMPO_MIN_BPM ||
		config.tempoBpm > TEMPO_MAX_BPM
	) {
		problems.push(`tempo must be between ${TEMPO_MIN_BPM} and ${TEMPO_MAX_BPM} BPM`);
	}
	const allowed = options.allowAssessment
		? ['practice', 'adaptive', 'assessment']
		: ['practice', 'adaptive'];
	if (!allowed.includes(config.mode)) {
		problems.push(`mode "${config.mode}" is not available here`);
	}
	return problems;
}

/** Roots allowed by the configuration for which a pattern with these offsets fits. */
export function rootsForPattern(config: ExerciseConfig, offsets: readonly number[]): number[] {
	const rootMin = config.rootMode === 'fixed' ? config.fixedRootMidi! : config.rootMinMidi;
	const rootMax = config.rootMode === 'fixed' ? config.fixedRootMidi! : config.rootMaxMidi;
	return eligibleRoots({
		offsets,
		rootMin,
		rootMax,
		playableMin: PLAYABLE_MIN_MIDI,
		playableMax: PLAYABLE_MAX_MIDI
	});
}

export function chooseRoot(rng: Rng, config: ExerciseConfig, offsets: readonly number[]): number {
	const roots = rootsForPattern(config, offsets);
	if (roots.length === 0) {
		throw new RangeError('No root in the configured range keeps the pattern playable');
	}
	return pick(rng, roots);
}

/** Answer options in the definition's (catalog) order: predictable for keyboard shortcuts. */
export function orderedOptions(
	definition: { structures: readonly AnswerOption[] },
	pool: readonly StructureId[]
): AnswerOption[] {
	const selected = new Set(pool);
	return definition.structures.filter((s) => selected.has(s.id)).map((s) => ({ ...s }));
}
