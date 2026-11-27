/**
 * Chord quality recognition (roadmap §3.4, AG-017).
 *
 * MVP: root-position closed voicings played simultaneously. Arpeggio playback is planned for
 * M10 (AG-044) and is not offered by this version.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { CATALOG_VERSION, CHORDS, getChord, isChordId } from '../music/catalog.js';
import { chordPattern } from '../music/patterns.js';
import { chooseRoot, orderedOptions, rootsForPattern } from './common.js';
import type { ChordConfig, ExerciseDefinition } from './types.js';

export const CHORD_EXERCISE_ID = 'chord-recognition';

export const chordExercise: ExerciseDefinition<ChordConfig> = {
	id: CHORD_EXERCISE_ID,
	category: 'chord',
	name: 'Chord recognition',
	description: 'Identify the quality of a chord played in root position.',
	version: '1.0.0',
	prompt: 'Which chord do you hear?',
	structures: CHORDS.map((chord) => ({ id: chord.id, label: chord.name })),
	playbackModes: [
		{ id: 'harmonic', label: 'Harmonic', description: 'All notes together, in root position.' }
	],
	defaultPlayback: 'harmonic',

	validate(config) {
		const problems: string[] = [];
		for (const id of config.answerPool) {
			if (!isChordId(id)) continue;
			const chord = getChord(id);
			if (rootsForPattern(config, chord.offsets).length === 0) {
				problems.push(`${chord.name} does not fit in the selected root range`);
			}
		}
		return problems;
	},

	generate(config, { target, rng }) {
		if (!isChordId(target) || !config.answerPool.includes(target)) {
			throw new RangeError(`Target ${target} is not in the answer pool`);
		}
		const chord = getChord(target);
		const rootMidi = chooseRoot(rng, config, chord.offsets);
		return {
			prompt: this.prompt,
			category: 'chord',
			audio: chordPattern(rootMidi, chord.offsets, {
				tempoBpm: config.tempoBpm,
				instrument: config.instrument
			}),
			options: orderedOptions(this, config.answerPool),
			target,
			rootMidi,
			actualPlayback: 'harmonic',
			generatorVersion: this.version,
			catalogVersion: CATALOG_VERSION
		};
	},

	explain(target) {
		if (!isChordId(target)) return '';
		const { name, offsets, description } = getChord(target);
		return `${name}: semitones ${offsets.join(', ')} above the root. ${description}`;
	}
};
