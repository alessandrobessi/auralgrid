/**
 * Scale recognition (roadmap §3.3, AG-016).
 *
 * Complete scales are played over one octave including the upper tonic, so recognition trains
 * both pitch relationships and note count (pentatonic and blues scales have fewer notes).
 * Aliases (Ionian = major, Aeolian = natural minor) are never separate answers.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { CATALOG_VERSION, SCALES, getScale, isScaleId } from '../music/catalog.js';
import { scaleOffsets, scalePattern, type ScaleDirection } from '../music/patterns.js';
import { pick } from '../random.js';
import { chooseRoot, orderedOptions, rootsForPattern } from './common.js';
import type { ExerciseDefinition, ScaleConfig, ScalePlaybackSetting } from './types.js';

export const SCALE_EXERCISE_ID = 'scale-recognition';

export function scaleDirectionsFor(setting: ScalePlaybackSetting): ScaleDirection[] {
	return setting === 'mixed' ? ['ascending', 'descending', 'both'] : [setting];
}

export const scaleExercise: ExerciseDefinition<ScaleConfig> = {
	id: SCALE_EXERCISE_ID,
	category: 'scale',
	name: 'Scale recognition',
	description:
		'Identify a scale played over one octave. Pentatonic and blues scales can also be recognised by their number of notes.',
	version: '1.0.0',
	prompt: 'Which scale do you hear?',
	structures: SCALES.map((scale) => ({ id: scale.id, label: scale.name })),
	playbackModes: [
		{ id: 'ascending', label: 'Ascending', description: 'From the root up to the octave.' },
		{ id: 'descending', label: 'Descending', description: 'From the octave down to the root.' },
		{
			id: 'both',
			label: 'Up and down',
			description: 'Up to the octave and back, without repeating the top note.'
		},
		{
			id: 'mixed',
			label: 'Mixed',
			description: 'A random choice of ascending, descending, or up and down for each question.'
		}
	],
	defaultPlayback: 'ascending',

	validate(config) {
		const problems: string[] = [];
		for (const id of config.answerPool) {
			if (!isScaleId(id)) continue;
			const scale = getScale(id);
			for (const direction of scaleDirectionsFor(config.playback)) {
				if (rootsForPattern(config, scaleOffsets(scale.offsets, direction)).length === 0) {
					problems.push(`${scale.name} (${direction}) does not fit in the selected root range`);
				}
			}
		}
		return problems;
	},

	generate(config, { target, rng }) {
		if (!isScaleId(target) || !config.answerPool.includes(target)) {
			throw new RangeError(`Target ${target} is not in the answer pool`);
		}
		const scale = getScale(target);
		const direction = pick(rng, scaleDirectionsFor(config.playback));
		const rootMidi = chooseRoot(rng, config, scaleOffsets(scale.offsets, direction));
		return {
			prompt: this.prompt,
			category: 'scale',
			audio: scalePattern(rootMidi, scale.offsets, direction, {
				tempoBpm: config.tempoBpm,
				instrument: config.instrument
			}),
			options: orderedOptions(this, config.answerPool),
			target,
			rootMidi,
			actualPlayback: direction,
			generatorVersion: this.version,
			catalogVersion: CATALOG_VERSION
		};
	},

	explain(target) {
		if (!isScaleId(target)) return '';
		const { name, offsets, description } = getScale(target);
		return `${name}: ${offsets.length} notes (semitones ${offsets.join(', ')}). ${description}`;
	}
};
