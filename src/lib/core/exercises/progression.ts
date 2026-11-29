/**
 * Chord progression recognition (ADR 0017).
 *
 * The configured root range is the range of keys (tonics). Each question plays the progression
 * in one key as voice-led block chords with a bass note (`voiceProgression`), and the answers
 * are Roman-numeral progressions, so the answer does not depend on the key.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { CATALOG_VERSION } from '../music/catalog.js';
import { progressionPattern } from '../music/patterns.js';
import {
	PROGRESSIONS,
	getProgression,
	isProgressionId,
	voiceProgression
} from '../music/progressions.js';
import { chooseRoot, orderedOptions, rootsForPattern } from './common.js';
import type { ExerciseDefinition, ProgressionConfig } from './types.js';

export const PROGRESSION_EXERCISE_ID = 'progression-recognition';

/** Every note offset (relative to the tonic) that a progression sounds. */
function progressionOffsets(id: string): number[] {
	return voiceProgression(getProgression(id)!).flat();
}

export const progressionExercise: ExerciseDefinition<ProgressionConfig> = {
	id: PROGRESSION_EXERCISE_ID,
	category: 'progression',
	name: 'Chord progressions',
	description: 'Identify common progressions in major and minor keys, written as Roman numerals.',
	version: '1.0.0',
	prompt: 'Which progression do you hear?',
	structures: PROGRESSIONS.map((p) => ({ id: p.id, label: p.name })),
	playbackModes: [
		{
			id: 'block',
			label: 'Block chords',
			description: 'Each chord held for two beats, with a bass note and smooth voice leading.'
		}
	],
	defaultPlayback: 'block',

	validate(config) {
		const problems: string[] = [];
		for (const id of config.answerPool) {
			if (!isProgressionId(id)) continue;
			if (rootsForPattern(config, progressionOffsets(id)).length === 0) {
				problems.push(`${getProgression(id)!.name} does not fit in the selected key range`);
			}
		}
		return problems;
	},

	generate(config, { target, rng }) {
		if (!isProgressionId(target) || !config.answerPool.includes(target)) {
			throw new RangeError(`Target ${target} is not in the answer pool`);
		}
		const voicing = voiceProgression(getProgression(target)!);
		const tonic = chooseRoot(rng, config, voicing.flat());
		return {
			prompt: this.prompt,
			category: 'progression',
			audio: progressionPattern(
				voicing.map((chord) => chord.map((offset) => tonic + offset)),
				{ tempoBpm: config.tempoBpm, instrument: config.instrument }
			),
			options: orderedOptions(this, config.answerPool),
			target,
			rootMidi: tonic,
			actualPlayback: 'block',
			generatorVersion: this.version,
			catalogVersion: CATALOG_VERSION
		};
	},

	explain(target) {
		const definition = getProgression(target);
		if (!definition) return '';
		const key = definition.key === 'major' ? 'major key' : 'minor key';
		return `${definition.name} (${key}): ${definition.description}`;
	}
};
