/**
 * Human-readable description of a stored session configuration (history and session detail).
 * Labels come from the registry; IDs that are no longer in the catalog are shown as stored.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { midiToNoteName } from '../music/midi.js';
import { getPreset } from './presets.js';
import { getExercise, listExercises } from './registry.js';
import type { ExerciseConfig } from './types.js';

export interface ConfigLine {
	label: string;
	value: string;
}

export function presetName(config: Pick<ExerciseConfig, 'presetId'>): string | null {
	const id = config.presetId?.split('@')[0];
	if (!id) return null;
	return getPreset(id)?.name ?? id;
}

export function describeConfig(config: ExerciseConfig): ConfigLine[] {
	const exercise = getExercise(config.exerciseId);
	const labels = new Map(exercise?.structures.map((s) => [s.id, s.label]) ?? []);
	const playback =
		exercise?.playbackModes.find((mode) => mode.id === config.playback)?.label ?? config.playback;
	const preset = presetName(config);
	return [
		{
			label: 'Preset',
			value: preset ? `${preset} (${config.presetId?.split('@')[1] ?? '?'})` : 'Custom'
		},
		{ label: 'Answers', value: config.answerPool.map((id) => labels.get(id) ?? id).join(', ') },
		{ label: 'Playback', value: playback },
		{
			label: 'Starting note',
			value:
				config.rootMode === 'fixed' && config.fixedRootMidi !== undefined
					? `Fixed: ${midiToNoteName(config.fixedRootMidi)}`
					: `Random, ${midiToNoteName(config.rootMinMidi)}–${midiToNoteName(config.rootMaxMidi)}`
		},
		{ label: 'Tempo', value: `${config.tempoBpm} BPM` },
		{
			label: 'Length',
			value: config.questionCount === null ? 'Unlimited' : `${config.questionCount} questions`
		},
		{
			label: 'Instrument',
			value: config.instrument === 'synth' ? 'Synthesizer' : config.instrument
		},
		{ label: 'Mode', value: config.mode[0].toUpperCase() + config.mode.slice(1) }
	];
}

/** Display label of a structure ID in a category; unknown IDs are shown as stored. */
export function structureLabel(category: string, id: string): string {
	const exercise = listExercises().find((e) => e.category === category);
	return exercise?.structures.find((s) => s.id === id)?.label ?? id;
}

/** Catalog order of a category's structures. */
export function structureOrder(category: string): string[] {
	return (
		listExercises()
			.find((e) => e.category === category)
			?.structures.map((s) => s.id) ?? []
	);
}
