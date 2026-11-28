/**
 * Chord quality recognition (roadmap §3.4, AG-017).
 *
 * Root-position closed voicings, played together (harmonic) or as an arpeggio up or down
 * (AG-044). `mixed` picks one of the three per question; the realized arrangement is stored as
 * the question's actual playback. Harmonic generation consumes the random source exactly as
 * before arpeggios existed, so earlier outputs are unchanged.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { CATALOG_VERSION, CHORDS, getChord, isChordId } from '../music/catalog.js';
import { chordPattern, type ChordArrangement } from '../music/patterns.js';
import { pick } from '../random.js';
import { chooseRoot, orderedOptions, rootsForPattern } from './common.js';
import type { ChordConfig, ExerciseDefinition } from './types.js';

export const CHORD_EXERCISE_ID = 'chord-recognition';

const CHORD_ARRANGEMENTS: readonly ChordArrangement[] = [
	'harmonic',
	'arpeggio-up',
	'arpeggio-down'
];

export const chordExercise: ExerciseDefinition<ChordConfig> = {
	id: CHORD_EXERCISE_ID,
	category: 'chord',
	name: 'Chord recognition',
	description: 'Identify the quality of a chord played in root position.',
	version: '1.0.0',
	prompt: 'Which chord do you hear?',
	structures: CHORDS.map((chord) => ({ id: chord.id, label: chord.name })),
	playbackModes: [
		{ id: 'harmonic', label: 'Harmonic', description: 'All notes together, in root position.' },
		{
			id: 'arpeggio-up',
			label: 'Arpeggio up',
			description: 'One note at a time, from the root up.'
		},
		{
			id: 'arpeggio-down',
			label: 'Arpeggio down',
			description: 'One note at a time, from the top note down.'
		},
		{
			id: 'mixed',
			label: 'Mixed',
			description: 'Harmonic, arpeggio up, or arpeggio down, chosen at random for each question.'
		}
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
		const arrangement: ChordArrangement =
			config.playback === 'mixed' ? pick(rng, CHORD_ARRANGEMENTS) : config.playback;
		return {
			prompt: this.prompt,
			category: 'chord',
			audio: chordPattern(
				rootMidi,
				chord.offsets,
				{ tempoBpm: config.tempoBpm, instrument: config.instrument },
				arrangement
			),
			options: orderedOptions(this, config.answerPool),
			target,
			rootMidi,
			actualPlayback: arrangement,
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
