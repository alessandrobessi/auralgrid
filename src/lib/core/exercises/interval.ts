/**
 * Interval recognition (roadmap §3.2, AG-013).
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { CATALOG_VERSION, INTERVALS, getInterval, isIntervalId } from '../music/catalog.js';
import { intervalOffsets, intervalPattern, type IntervalPlayback } from '../music/patterns.js';
import { pick } from '../random.js';
import { chooseRoot, orderedOptions, rootsForPattern } from './common.js';
import type { ExerciseDefinition, IntervalConfig, IntervalPlaybackSetting } from './types.js';

export const INTERVAL_EXERCISE_ID = 'interval-recognition';

const CONCRETE_PLAYBACKS: readonly IntervalPlayback[] = ['ascending', 'descending', 'harmonic'];

/**
 * Concrete playbacks a target may receive. Harmonic unison is a single sounding pitch, which is
 * trivially recognisable and not a meaningful interval question, so it is never generated.
 */
export function intervalPlaybacksFor(
	setting: IntervalPlaybackSetting,
	semitones: number
): IntervalPlayback[] {
	const candidates = setting === 'mixed' ? CONCRETE_PLAYBACKS : [setting];
	return candidates.filter((playback) => !(semitones === 0 && playback === 'harmonic'));
}

export const intervalExercise: ExerciseDefinition<IntervalConfig> = {
	id: INTERVAL_EXERCISE_ID,
	category: 'interval',
	name: 'Interval recognition',
	description: 'Identify the distance between two notes.',
	version: '1.0.0',
	prompt: 'Which interval do you hear?',
	structures: INTERVALS.map((interval) => ({ id: interval.id, label: interval.name })),
	playbackModes: [
		{ id: 'ascending', label: 'Ascending', description: 'Lower note first, then the upper note.' },
		{
			id: 'descending',
			label: 'Descending',
			description: 'Upper note first, then the lower note.'
		},
		{ id: 'harmonic', label: 'Harmonic', description: 'Both notes together.' },
		{
			id: 'mixed',
			label: 'Mixed',
			description: 'A random choice of ascending, descending, or harmonic for each question.'
		}
	],
	defaultPlayback: 'ascending',

	validate(config) {
		const problems: string[] = [];
		if (config.playback === 'harmonic' && config.answerPool.includes('P1')) {
			problems.push('Unison cannot be played harmonically; remove it or choose another playback');
		}
		for (const id of config.answerPool) {
			if (!isIntervalId(id)) continue;
			const { semitones, name } = getInterval(id);
			for (const playback of intervalPlaybacksFor(config.playback, semitones)) {
				if (rootsForPattern(config, intervalOffsets(semitones, playback)).length === 0) {
					problems.push(`${name} (${playback}) does not fit in the selected root range`);
				}
			}
		}
		return problems;
	},

	generate(config, { target, rng }) {
		if (!isIntervalId(target) || !config.answerPool.includes(target)) {
			throw new RangeError(`Target ${target} is not in the answer pool`);
		}
		const { semitones } = getInterval(target);
		const playback = pick(rng, intervalPlaybacksFor(config.playback, semitones));
		const rootMidi = chooseRoot(rng, config, intervalOffsets(semitones, playback));
		return {
			prompt: this.prompt,
			category: 'interval',
			audio: intervalPattern(rootMidi, semitones, playback, {
				tempoBpm: config.tempoBpm,
				instrument: config.instrument
			}),
			options: orderedOptions(this, config.answerPool),
			target,
			rootMidi,
			actualPlayback: playback,
			generatorVersion: this.version,
			catalogVersion: CATALOG_VERSION
		};
	},

	explain(target) {
		if (!isIntervalId(target)) return '';
		const { name, semitones, description } = getInterval(target);
		return `${name}: ${semitones} ${semitones === 1 ? 'semitone' : 'semitones'}. ${description}`;
	}
};
