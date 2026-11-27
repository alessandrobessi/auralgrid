import { describe, expect, it } from 'vitest';
import {
	CATALOG_VERSION,
	CHORD_IDS,
	CHORDS,
	INTERVAL_IDS,
	INTERVALS,
	SCALE_IDS,
	SCALES,
	getChord,
	getInterval,
	getScale,
	resolveChordId,
	resolveIntervalId,
	resolveScaleId
} from '#lib/core/music/catalog.js';

/** Expected values transcribed from roadmap §3.2–§3.4. */
const expectedIntervals: Record<string, number> = {
	P1: 0,
	m2: 1,
	M2: 2,
	m3: 3,
	M3: 4,
	P4: 5,
	TT: 6,
	P5: 7,
	m6: 8,
	M6: 9,
	m7: 10,
	M7: 11,
	P8: 12
};

const expectedScales: Record<string, number[]> = {
	major: [0, 2, 4, 5, 7, 9, 11],
	'natural-minor': [0, 2, 3, 5, 7, 8, 10],
	'harmonic-minor': [0, 2, 3, 5, 7, 8, 11],
	'melodic-minor': [0, 2, 3, 5, 7, 9, 11],
	'major-pentatonic': [0, 2, 4, 7, 9],
	'minor-pentatonic': [0, 3, 5, 7, 10],
	'minor-blues': [0, 3, 5, 6, 7, 10],
	'major-blues': [0, 2, 3, 4, 7, 9],
	dorian: [0, 2, 3, 5, 7, 9, 10],
	phrygian: [0, 1, 3, 5, 7, 8, 10],
	lydian: [0, 2, 4, 6, 7, 9, 11],
	mixolydian: [0, 2, 4, 5, 7, 9, 10],
	locrian: [0, 1, 3, 5, 6, 8, 10]
};

const expectedChords: Record<string, number[]> = {
	maj: [0, 4, 7],
	min: [0, 3, 7],
	dim: [0, 3, 6],
	aug: [0, 4, 8],
	sus2: [0, 2, 7],
	sus4: [0, 5, 7],
	maj7: [0, 4, 7, 11],
	min7: [0, 3, 7, 10],
	dom7: [0, 4, 7, 10],
	'half-dim7': [0, 3, 6, 10],
	dim7: [0, 3, 6, 9],
	'min-maj7': [0, 3, 7, 11]
};

function isStrictlyAscending(values: readonly number[]): boolean {
	return values.every((value, index) => index === 0 || value > values[index - 1]);
}

describe('catalog version', () => {
	it('is a semantic version string', () => {
		expect(CATALOG_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
	});
});

describe('intervals', () => {
	it('match the specification exactly, in order', () => {
		expect(Object.fromEntries(INTERVALS.map((i) => [i.id, i.semitones]))).toEqual(
			expectedIntervals
		);
		expect(INTERVALS.map((i) => i.id)).toEqual([...INTERVAL_IDS]);
	});

	it('cover every simple interval once, with semitones 0–12', () => {
		expect(INTERVALS.map((i) => i.semitones)).toEqual(Array.from({ length: 13 }, (_, n) => n));
	});

	it('treat augmented fourth and diminished fifth as aliases of the tritone', () => {
		expect(resolveIntervalId('A4')).toBe('TT');
		expect(resolveIntervalId('d5')).toBe('TT');
		expect(INTERVALS.some((i) => (i.id as string) === 'A4' || (i.id as string) === 'd5')).toBe(
			false
		);
	});
});

describe('scales', () => {
	it('match the specification exactly, in order', () => {
		expect(Object.fromEntries(SCALES.map((s) => [s.id, s.offsets]))).toEqual(expectedScales);
		expect(SCALES.map((s) => s.id)).toEqual([...SCALE_IDS]);
	});

	it('start at the root and stay strictly ascending within one octave', () => {
		for (const scale of SCALES) {
			expect(scale.offsets[0], scale.id).toBe(0);
			expect(isStrictlyAscending(scale.offsets), scale.id).toBe(true);
			expect(Math.max(...scale.offsets), scale.id).toBeLessThan(12);
		}
	});

	it('have unique pitch sets, so no two answers sound the same', () => {
		const sets = SCALES.map((s) => s.offsets.join(','));
		expect(new Set(sets).size).toBe(SCALES.length);
	});

	it('treat Ionian and Aeolian as aliases, not separate answers', () => {
		expect(resolveScaleId('ionian')).toBe('major');
		expect(resolveScaleId('aeolian')).toBe('natural-minor');
		const ids = SCALES.map((s) => s.id as string);
		expect(ids).not.toContain('ionian');
		expect(ids).not.toContain('aeolian');
	});

	it('label melodic minor as the jazz (same in both directions) form', () => {
		expect(getScale('melodic-minor').name).toMatch(/jazz/i);
		expect(getScale('melodic-minor').description).toMatch(/both directions/);
	});
});

describe('chords', () => {
	it('match the specification exactly, in order', () => {
		expect(Object.fromEntries(CHORDS.map((c) => [c.id, c.offsets]))).toEqual(expectedChords);
		expect(CHORDS.map((c) => c.id)).toEqual([...CHORD_IDS]);
	});

	it('are root-position closed voicings within one octave', () => {
		for (const chord of CHORDS) {
			expect(chord.offsets[0], chord.id).toBe(0);
			expect(isStrictlyAscending(chord.offsets), chord.id).toBe(true);
			expect(Math.max(...chord.offsets), chord.id).toBeLessThan(12);
			expect(chord.offsets.length, chord.id).toBeGreaterThanOrEqual(3);
		}
	});

	it('have unique pitch sets', () => {
		const sets = CHORDS.map((c) => c.offsets.join(','));
		expect(new Set(sets).size).toBe(CHORDS.length);
	});
});

describe('identifiers and lookup', () => {
	const all = [...INTERVALS, ...SCALES, ...CHORDS];

	it('are unique within each category and never collide with aliases', () => {
		for (const items of [INTERVALS, SCALES, CHORDS]) {
			const ids = items.map((item) => item.id as string);
			const aliases = items.flatMap((item) => item.aliases);
			expect(new Set(ids).size).toBe(ids.length);
			expect(new Set(aliases).size).toBe(aliases.length);
			for (const alias of aliases) expect(ids).not.toContain(alias);
		}
	});

	it('use stable, label-independent identifier syntax', () => {
		for (const item of all) expect(item.id).toMatch(/^[A-Za-z0-9-]+$/);
	});

	it('have non-empty names and descriptions', () => {
		for (const item of all) {
			expect(item.name.trim().length, item.id).toBeGreaterThan(0);
			expect(item.description.trim().length, item.id).toBeGreaterThan(0);
		}
	});

	it('resolves canonical IDs, aliases, and unknown values', () => {
		expect(getInterval('P5').semitones).toBe(7);
		expect(getChord('dom7').offsets).toEqual([0, 4, 7, 10]);
		expect(resolveChordId('m7b5')).toBe('half-dim7');
		expect(resolveChordId('min7')).toBe('min7');
		expect(resolveScaleId('Major')).toBeUndefined();
		expect(resolveIntervalId('nope')).toBeUndefined();
	});
});
