/**
 * Versioned presets (roadmap §3.5). Starting a session copies the resulting configuration, so a
 * later preset change never alters historical sessions. Change a preset's content only together
 * with its `version`.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { DEFAULT_ROOT_MAX_MIDI, DEFAULT_ROOT_MIN_MIDI } from '../music/midi.js';
import { DEFAULT_TEMPO_BPM } from '../music/patterns.js';
import { INTERVAL_IDS } from '../music/catalog.js';
import { CHORD_EXERCISE_ID } from './chord.js';
import { INTERVAL_EXERCISE_ID } from './interval.js';
import { PROGRESSION_EXERCISE_ID } from './progression.js';
import { SCALE_EXERCISE_ID } from './scale.js';
import { getExercise } from './registry.js';
import type { ExerciseConfig, QuestionCount, StructureId } from './types.js';

export interface Preset {
	id: string;
	version: number;
	exerciseId: string;
	name: string;
	description: string;
	answerPool: readonly StructureId[];
	playback: ExerciseConfig['playback'];
}

export const PRESETS: readonly Preset[] = [
	{
		id: 'basic-intervals',
		version: 1,
		exerciseId: INTERVAL_EXERCISE_ID,
		name: 'Basic intervals',
		description: 'Minor and major thirds, perfect fourth, fifth, and octave, played upward.',
		answerPool: ['m3', 'M3', 'P4', 'P5', 'P8'],
		playback: 'ascending'
	},
	{
		id: 'all-simple-intervals',
		version: 1,
		exerciseId: INTERVAL_EXERCISE_ID,
		name: 'All simple intervals',
		description: 'Every interval from unison to octave, in mixed directions.',
		answerPool: [...INTERVAL_IDS],
		playback: 'mixed'
	},
	{
		id: 'major-vs-minor-scales',
		version: 1,
		exerciseId: SCALE_EXERCISE_ID,
		name: 'Major vs minor scales',
		description: 'Major and natural minor, played upward.',
		answerPool: ['major', 'natural-minor'],
		playback: 'ascending'
	},
	{
		id: 'minor-scale-family',
		version: 1,
		exerciseId: SCALE_EXERCISE_ID,
		name: 'Minor scale family',
		description: 'Natural, harmonic, and melodic (jazz) minor, played upward.',
		answerPool: ['natural-minor', 'harmonic-minor', 'melodic-minor'],
		playback: 'ascending'
	},
	{
		id: 'pentatonic-and-blues',
		version: 1,
		exerciseId: SCALE_EXERCISE_ID,
		name: 'Pentatonic and blues',
		description: 'Major and minor pentatonic, major and minor blues, played upward.',
		answerPool: ['major-pentatonic', 'minor-pentatonic', 'major-blues', 'minor-blues'],
		playback: 'ascending'
	},
	{
		id: 'modes',
		version: 1,
		exerciseId: SCALE_EXERCISE_ID,
		name: 'Modes',
		description: 'The seven modes of the major scale, played upward.',
		answerPool: ['major', 'natural-minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian'],
		playback: 'ascending'
	},
	{
		id: 'major-vs-minor-chords',
		version: 1,
		exerciseId: CHORD_EXERCISE_ID,
		name: 'Major vs minor chords',
		description: 'Major and minor triads in root position.',
		answerPool: ['maj', 'min'],
		playback: 'harmonic'
	},
	{
		id: 'triads',
		version: 1,
		exerciseId: CHORD_EXERCISE_ID,
		name: 'Triads',
		description: 'Major, minor, diminished, and augmented triads.',
		answerPool: ['maj', 'min', 'dim', 'aug'],
		playback: 'harmonic'
	},
	{
		id: 'seventh-chords',
		version: 1,
		exerciseId: CHORD_EXERCISE_ID,
		name: 'Seventh chords',
		description: 'Major, minor, dominant, half-diminished, diminished, and minor-major sevenths.',
		answerPool: ['maj7', 'min7', 'dom7', 'half-dim7', 'dim7', 'min-maj7'],
		playback: 'harmonic'
	},
	{
		id: 'major-progressions',
		version: 1,
		exerciseId: PROGRESSION_EXERCISE_ID,
		name: 'Major-key progressions',
		description: 'I–IV–V–I, I–V–vi–IV, I–vi–IV–V, and ii–V–I.',
		answerPool: ['I-IV-V-I', 'I-V-vi-IV', 'I-vi-IV-V', 'ii-V-I'],
		playback: 'block'
	},
	{
		id: 'pop-progressions',
		version: 1,
		exerciseId: PROGRESSION_EXERCISE_ID,
		name: 'Pop progressions',
		description: 'Four loops built from the same chords: I, IV, V, and vi.',
		answerPool: ['I-V-vi-IV', 'I-vi-IV-V', 'I-IV-I-V', 'vi-IV-I-V'],
		playback: 'block'
	},
	{
		id: 'minor-progressions',
		version: 1,
		exerciseId: PROGRESSION_EXERCISE_ID,
		name: 'Minor-key progressions',
		description: 'i–iv–V–i, i–VI–III–VII, i–VII–VI–V (Andalusian), and i–iv–VII–III.',
		answerPool: ['i-iv-V-i', 'i-VI-III-VII', 'i-VII-VI-V', 'i-iv-VII-III'],
		playback: 'block'
	}
];

export const DEFAULT_QUESTION_COUNT: QuestionCount = 20;

export function presetsFor(exerciseId: string): Preset[] {
	return PRESETS.filter((preset) => preset.exerciseId === exerciseId);
}

export function getPreset(id: string): Preset | undefined {
	return PRESETS.find((preset) => preset.id === id);
}

/**
 * Full configuration for a preset with the default settings (roadmap §4.2). `questionCount`
 * applies the user's preferred session length (AG-023).
 */
export function configFromPreset(
	preset: Preset,
	questionCount: QuestionCount = DEFAULT_QUESTION_COUNT
): ExerciseConfig {
	const exercise = getExercise(preset.exerciseId);
	if (!exercise) throw new RangeError(`Preset ${preset.id} refers to unknown exercise`);
	return {
		exerciseId: preset.exerciseId,
		category: exercise.category,
		playback: preset.playback,
		answerPool: [...preset.answerPool],
		rootMinMidi: DEFAULT_ROOT_MIN_MIDI,
		rootMaxMidi: DEFAULT_ROOT_MAX_MIDI,
		rootMode: 'random',
		instrument: 'synth',
		tempoBpm: DEFAULT_TEMPO_BPM,
		questionCount,
		mode: 'practice',
		presetId: `${preset.id}@${preset.version}`
	} as ExerciseConfig;
}
