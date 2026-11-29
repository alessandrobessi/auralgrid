/**
 * Chord progressions (ADR 0017): theory, voice leading, and the recognition exercise.
 */

import { describe, expect, it } from 'vitest';
import { parseExerciseConfig } from '#lib/contracts/exercise-config.js';
import { PLAYABLE_MAX_MIDI, PLAYABLE_MIN_MIDI } from '#lib/core/exercises/common.js';
import { configFromPreset, getPreset } from '#lib/core/exercises/presets.js';
import { progressionExercise } from '#lib/core/exercises/progression.js';
import { validateExerciseConfig } from '#lib/core/exercises/registry.js';
import { validatePattern } from '#lib/core/music/patterns.js';
import {
	PROGRESSIONS,
	PROGRESSION_IDS,
	getProgression,
	progressionChords,
	voiceProgression
} from '#lib/core/music/progressions.js';
import { seededRng } from '#lib/core/random.js';

const pcs = (notes: readonly number[]) =>
	[...new Set(notes.map((n) => ((n % 12) + 12) % 12))].sort((a, b) => a - b);

/** Expected chords in C, as sorted pitch classes, from standard harmony. */
const IN_C: Record<string, number[][]> = {
	'I-IV-V-I': [
		[0, 4, 7],
		[0, 5, 9],
		[2, 7, 11],
		[0, 4, 7]
	],
	'I-V-vi-IV': [
		[0, 4, 7],
		[2, 7, 11],
		[0, 4, 9],
		[0, 5, 9]
	],
	'I-vi-IV-V': [
		[0, 4, 7],
		[0, 4, 9],
		[0, 5, 9],
		[2, 7, 11]
	],
	'ii-V-I': [
		[2, 5, 9],
		[2, 7, 11],
		[0, 4, 7]
	],
	'I-IV-I-V': [
		[0, 4, 7],
		[0, 5, 9],
		[0, 4, 7],
		[2, 7, 11]
	],
	'vi-IV-I-V': [
		[0, 4, 9],
		[0, 5, 9],
		[0, 4, 7],
		[2, 7, 11]
	],
	// C minor: Cm, Fm, G (harmonic minor), Cm …
	'i-iv-V-i': [
		[0, 3, 7],
		[0, 5, 8],
		[2, 7, 11],
		[0, 3, 7]
	],
	'i-VI-III-VII': [
		[0, 3, 7],
		[0, 3, 8],
		[3, 7, 10],
		[2, 5, 10]
	],
	'i-VII-VI-V': [
		[0, 3, 7],
		[2, 5, 10],
		[0, 3, 8],
		[2, 7, 11]
	],
	'i-iv-VII-III': [
		[0, 3, 7],
		[0, 5, 8],
		[2, 5, 10],
		[3, 7, 10]
	]
};

describe('progression catalog', () => {
	it('has ten progressions with unique IDs, names from their numerals, and descriptions', () => {
		expect(PROGRESSIONS.map((p) => p.id)).toEqual([...PROGRESSION_IDS]);
		for (const p of PROGRESSIONS) {
			expect(p.name).toBe(p.numerals.join('–'));
			expect(p.description.length).toBeGreaterThan(20);
			expect(['major', 'minor']).toContain(p.key);
		}
	});

	it('spells every chord according to diatonic harmony', () => {
		for (const p of PROGRESSIONS) {
			const chords = progressionChords(p).map(({ degree, quality }) =>
				pcs({ maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6] }[quality].map((i) => degree + i))
			);
			expect(chords, p.id).toEqual(IN_C[p.id]);
		}
	});
});

describe('voice leading', () => {
	it('plays the right chord with the root in the bass, in range, in ascending voices', () => {
		for (const p of PROGRESSIONS) {
			const voicing = voiceProgression(p);
			const chords = progressionChords(p);
			voicing.forEach(([bass, ...upper], i) => {
				expect(pcs(upper), `${p.id} chord ${i}`).toEqual(IN_C[p.id][i]);
				expect(((bass % 12) + 12) % 12).toBe(chords[i].degree % 12);
				expect(bass).toBeGreaterThanOrEqual(-24);
				expect(bass).toBeLessThan(0);
				expect(upper[0]).toBeGreaterThanOrEqual(-2);
				expect(upper[2]).toBeLessThanOrEqual(19);
				expect(upper[0] < upper[1] && upper[1] < upper[2]).toBe(true);
				expect(upper[0] - bass).toBeGreaterThanOrEqual(5);
			});
		}
	});

	it('moves the upper voices smoothly (no voice leaps more than a fourth)', () => {
		for (const p of PROGRESSIONS) {
			const voicing = voiceProgression(p);
			for (let i = 1; i < voicing.length; i++) {
				const moves = voicing[i].slice(1).map((note, v) => Math.abs(note - voicing[i - 1][v + 1]));
				expect(Math.max(...moves), `${p.id} into chord ${i}`).toBeLessThanOrEqual(5);
			}
		}
		// Deterministic.
		expect(voiceProgression(getProgression('I-V-vi-IV')!)).toEqual(
			voiceProgression(getProgression('I-V-vi-IV')!)
		);
	});
});

describe('progression exercise', () => {
	it('generates playable questions in a key within the configured range', () => {
		const config = configFromPreset(getPreset('major-progressions')!);
		expect(validateExerciseConfig(config)).toEqual([]);
		const rng = seededRng(5);
		for (const target of config.answerPool) {
			for (let i = 0; i < 20; i++) {
				const question = progressionExercise.generate(config as never, { target, rng });
				expect(question.target).toBe(target);
				expect(question.category).toBe('progression');
				expect(question.rootMidi).toBeGreaterThanOrEqual(config.rootMinMidi);
				expect(question.rootMidi).toBeLessThanOrEqual(config.rootMaxMidi);
				expect(validatePattern(question.audio)).toEqual([]);
				expect(question.audio.events).toHaveLength(getProgression(target)!.numerals.length);
				for (const event of question.audio.events) {
					expect(event.midiNotes).toHaveLength(4);
					for (const note of event.midiNotes) {
						expect(note).toBeGreaterThanOrEqual(PLAYABLE_MIN_MIDI);
						expect(note).toBeLessThanOrEqual(PLAYABLE_MAX_MIDI);
					}
				}
				// Chords follow each other without overlapping.
				const events = question.audio.events;
				for (let e = 1; e < events.length; e++) {
					expect(events[e].startMs).toBeGreaterThanOrEqual(
						events[e - 1].startMs + events[e - 1].durationMs
					);
				}
				expect(question.options.map((o) => o.id)).toEqual(config.answerPool);
			}
		}
	});

	it('validates configurations and explains each answer', () => {
		for (const id of ['major-progressions', 'pop-progressions', 'minor-progressions']) {
			expect(parseExerciseConfig(configFromPreset(getPreset(id)!)).success, id).toBe(true);
		}
		const base = configFromPreset(getPreset('pop-progressions')!);
		expect(parseExerciseConfig({ ...base, playback: 'harmonic' }).success).toBe(false);
		expect(parseExerciseConfig({ ...base, answerPool: ['I-V-vi-IV', 'maj'] }).success).toBe(false);
		// A key range so high the voicing would leave the playable range.
		expect(
			validateExerciseConfig({ ...base, rootMinMidi: 100, rootMaxMidi: 108 }).length
		).toBeGreaterThan(0);
		expect(progressionExercise.explain('i-VII-VI-V')).toMatch(/^i–VII–VI–V \(minor key\): /);
		expect(progressionExercise.explain('nope')).toBe('');
	});
});
