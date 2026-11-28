import { describe, expect, it } from 'vitest';
import { CHORDS, SCALES, SCALE_IDS, CHORD_IDS } from '#lib/core/music/catalog.js';
import { scaleOffsets, validatePattern } from '#lib/core/music/patterns.js';
import { seededRng } from '#lib/core/random.js';
import { PLAYABLE_MAX_MIDI, PLAYABLE_MIN_MIDI } from '#lib/core/exercises/common.js';
import { chordExercise } from '#lib/core/exercises/chord.js';
import { scaleDirectionsFor, scaleExercise } from '#lib/core/exercises/scale.js';
import { parseExerciseConfig } from '#lib/contracts/exercise-config.js';
import type { ChordConfig, ScaleConfig } from '#lib/core/exercises/types.js';
import { presetConfig } from './fixtures.js';

const scaleBase = presetConfig('modes') as ScaleConfig;
const chordBase = presetConfig('seventh-chords') as ChordConfig;

describe('scale exercise', () => {
	it('generates every scale in every direction with the upper tonic and no doubled turning note', () => {
		for (const playback of ['ascending', 'descending', 'both', 'mixed'] as const) {
			const config: ScaleConfig = { ...scaleBase, playback, answerPool: [...SCALE_IDS] };
			expect(scaleExercise.validate(config)).toEqual([]);
			for (const scale of SCALES) {
				for (let seed = 0; seed < 25; seed++) {
					const q = scaleExercise.generate(config, { target: scale.id, rng: seededRng(seed) });
					expect(q.target).toBe(scale.id);
					expect(q.options.map((o) => o.id)).toContain(scale.id);
					expect(validatePattern(q.audio)).toEqual([]);
					expect(scaleDirectionsFor(playback)).toContain(q.actualPlayback);

					const notes = q.audio.events.map((e) => e.midiNotes[0]);
					const expected = scaleOffsets(
						scale.offsets,
						q.actualPlayback as 'ascending' | 'descending' | 'both'
					).map((o) => q.rootMidi + o);
					expect(notes).toEqual(expected);
					expect(notes).toContain(q.rootMidi + 12);
					expect(notes.filter((n) => n === q.rootMidi + 12)).toHaveLength(1);
					for (const note of notes) {
						expect(note).toBeGreaterThanOrEqual(PLAYABLE_MIN_MIDI);
						expect(note).toBeLessThanOrEqual(PLAYABLE_MAX_MIDI);
					}
				}
			}
		}
	});

	it('keeps every root inside the configured range and the playable range at the boundaries', () => {
		const high: ScaleConfig = { ...scaleBase, rootMinMidi: 90, rootMaxMidi: 100 };
		expect(scaleExercise.validate(high)).toEqual([]);
		for (let seed = 0; seed < 50; seed++) {
			const q = scaleExercise.generate(high, { target: 'lydian', rng: seededRng(seed) });
			expect(q.rootMidi).toBeGreaterThanOrEqual(90);
			expect(q.rootMidi + 12).toBeLessThanOrEqual(PLAYABLE_MAX_MIDI);
		}
		const tooHigh: ScaleConfig = { ...scaleBase, rootMinMidi: 100, rootMaxMidi: 108 };
		expect(scaleExercise.validate(tooHigh).join()).toMatch(/does not fit/);
	});

	it('does not offer Ionian or Aeolian as separate answers', () => {
		const ids = scaleExercise.structures.map((s) => s.id);
		expect(ids).not.toContain('ionian');
		expect(ids).not.toContain('aeolian');
		expect(parseExerciseConfig({ ...scaleBase, answerPool: ['major', 'ionian'] }).success).toBe(
			false
		);
	});

	it('labels melodic minor as the jazz form in options and explanations', () => {
		const option = scaleExercise.structures.find((s) => s.id === 'melodic-minor');
		expect(option?.label).toMatch(/jazz/i);
		expect(scaleExercise.explain('melodic-minor')).toMatch(/both directions/);
		expect(scaleExercise.explain('minor-pentatonic')).toMatch(/^Minor pentatonic: 5 notes/);
	});
});

describe('chord exercise', () => {
	it('plays every chord quality in root position with correct offsets and bounded notes', () => {
		const config: ChordConfig = { ...chordBase, answerPool: [...CHORD_IDS] };
		expect(chordExercise.validate(config)).toEqual([]);
		for (const chord of CHORDS) {
			for (let seed = 0; seed < 40; seed++) {
				const q = chordExercise.generate(config, { target: chord.id, rng: seededRng(seed) });
				expect(q.options.map((o) => o.id)).toContain(chord.id);
				expect(q.audio.events).toHaveLength(1);
				expect(q.audio.events[0].midiNotes).toEqual(chord.offsets.map((o) => q.rootMidi + o));
				expect(q.actualPlayback).toBe('harmonic');
				expect(validatePattern(q.audio)).toEqual([]);
				expect(q.rootMidi).toBeGreaterThanOrEqual(config.rootMinMidi);
				expect(q.rootMidi).toBeLessThanOrEqual(config.rootMaxMidi);
			}
		}
	});

	it('offers harmonic, arpeggio up, arpeggio down, and mixed playback (AG-044)', () => {
		expect(chordExercise.playbackModes.map((m) => m.id)).toEqual([
			'harmonic',
			'arpeggio-up',
			'arpeggio-down',
			'mixed'
		]);
		for (const playback of ['harmonic', 'arpeggio-up', 'arpeggio-down', 'mixed']) {
			const result = parseExerciseConfig({ ...chordBase, playback });
			expect(result.success, playback).toBe(true);
		}
	});

	it('plays arpeggios one note per beat in root position, up or down', () => {
		for (const chord of CHORDS) {
			const notes = (playback: ChordConfig['playback']) => {
				const question = chordExercise.generate(
					{
						...chordBase,
						playback,
						answerPool: [...CHORD_IDS],
						rootMode: 'fixed',
						fixedRootMidi: 60
					},
					{ target: chord.id, rng: seededRng(4) }
				);
				expect(validatePattern(question.audio)).toEqual([]);
				expect(question.actualPlayback).toBe(playback);
				return question.audio.events;
			};
			const harmonic = notes('harmonic');
			expect(harmonic).toHaveLength(1);
			expect(harmonic[0].midiNotes).toEqual(chord.offsets.map((o) => 60 + o));
			const up = notes('arpeggio-up');
			expect(up.map((e) => e.midiNotes)).toEqual(chord.offsets.map((o) => [60 + o]));
			expect(up.every((e, i) => i === 0 || e.startMs > up[i - 1].startMs)).toBe(true);
			const down = notes('arpeggio-down');
			expect(down.map((e) => e.midiNotes[0])).toEqual(chord.offsets.map((o) => 60 + o).reverse());
		}
	});

	it('mixes all three arrangements and records the realized one', () => {
		const rng = seededRng(9);
		const seen = new Set<string>();
		for (let i = 0; i < 60; i++) {
			const question = chordExercise.generate(
				{ ...chordBase, playback: 'mixed', answerPool: ['maj', 'min'] },
				{ target: 'maj', rng }
			);
			seen.add(question.actualPlayback);
			const events = question.audio.events.length;
			expect(question.actualPlayback === 'harmonic' ? events === 1 : events === 3).toBe(true);
		}
		expect([...seen].sort()).toEqual(['arpeggio-down', 'arpeggio-up', 'harmonic']);
	});

	it('explains each chord with its semitones', () => {
		expect(chordExercise.explain('dom7')).toMatch(/^Dominant seventh: semitones 0, 4, 7, 10/);
	});
});

describe('custom answer pools across categories', () => {
	it('rejects options from another category and pools with fewer than two options', () => {
		const cases = [
			{ ...scaleBase, answerPool: ['major', 'maj'] },
			{ ...scaleBase, answerPool: ['dorian'] },
			{ ...chordBase, answerPool: ['maj', 'm3'] },
			{ ...chordBase, answerPool: ['maj', 'maj'] }
		];
		for (const config of cases) expect(parseExerciseConfig(config).success).toBe(false);
	});

	it('rejects a category that does not match the exercise', () => {
		expect(parseExerciseConfig({ ...chordBase, exerciseId: 'scale-recognition' }).success).toBe(
			false
		);
	});
});
