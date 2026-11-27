import { describe, expect, it } from 'vitest';
import {
	DEFAULT_ROOT_MAX_MIDI,
	DEFAULT_ROOT_MIN_MIDI,
	eligibleRoots,
	isMidiNote,
	midiToFrequency,
	midiToNoteName,
	transpose
} from '#lib/core/music/midi.js';

describe('isMidiNote', () => {
	it('accepts integers 0–127 only', () => {
		expect(isMidiNote(0)).toBe(true);
		expect(isMidiNote(127)).toBe(true);
		for (const bad of [-1, 128, 60.5, Number.NaN, Infinity, '60', null, undefined]) {
			expect(isMidiNote(bad)).toBe(false);
		}
	});
});

describe('midiToFrequency', () => {
	it('maps A4 = 69 to 440 Hz', () => {
		expect(midiToFrequency(69)).toBe(440);
	});

	it('maps C4 = 60 to middle C', () => {
		expect(midiToFrequency(60)).toBeCloseTo(261.6256, 4);
	});

	it('doubles frequency every octave', () => {
		for (let midi = 0; midi <= 115; midi++) {
			expect(midiToFrequency(midi + 12) / midiToFrequency(midi)).toBeCloseTo(2, 12);
		}
		expect(midiToFrequency(81)).toBe(880);
		expect(midiToFrequency(57)).toBe(220);
	});

	it('supports a different reference pitch', () => {
		expect(midiToFrequency(69, 442)).toBe(442);
	});

	it('rejects invalid notes and references', () => {
		expect(() => midiToFrequency(128)).toThrow(RangeError);
		expect(() => midiToFrequency(-1)).toThrow(RangeError);
		expect(() => midiToFrequency(69, 0)).toThrow(RangeError);
	});
});

describe('midiToNoteName', () => {
	it('uses scientific pitch notation with C4 = 60', () => {
		expect(midiToNoteName(60)).toBe('C4');
		expect(midiToNoteName(69)).toBe('A4');
		expect(midiToNoteName(0)).toBe('C-1');
		expect(midiToNoteName(127)).toBe('G9');
		expect(midiToNoteName(59)).toBe('B3');
	});

	it('spells accidentals as sharps or flats', () => {
		expect(midiToNoteName(61)).toBe('C♯4');
		expect(midiToNoteName(61, { accidental: 'flat' })).toBe('D♭4');
		expect(midiToNoteName(70, { accidental: 'flat', octave: false })).toBe('B♭');
	});
});

describe('transpose', () => {
	it('transposes up and down', () => {
		expect(transpose(60, 7)).toBe(67);
		expect(transpose(60, -3)).toBe(57);
		expect(transpose(60, 0)).toBe(60);
	});

	it('rejects results outside the MIDI range instead of clipping', () => {
		expect(() => transpose(125, 3)).toThrow(RangeError);
		expect(() => transpose(2, -3)).toThrow(RangeError);
		expect(() => transpose(60, 1.5)).toThrow(RangeError);
	});
});

describe('eligibleRoots', () => {
	it('returns every root of the default range for a small ascending pattern', () => {
		const roots = eligibleRoots({
			offsets: [0, 7],
			rootMin: DEFAULT_ROOT_MIN_MIDI,
			rootMax: DEFAULT_ROOT_MAX_MIDI
		});
		expect(roots).toHaveLength(24);
		expect(roots[0]).toBe(48);
		expect(roots.at(-1)).toBe(71);
	});

	it('excludes roots whose pattern would exceed the playable maximum', () => {
		expect(eligibleRoots({ offsets: [0, 12], rootMin: 60, rootMax: 71, playableMax: 79 })).toEqual([
			60, 61, 62, 63, 64, 65, 66, 67
		]);
	});

	it('handles descending (negative) offsets against the playable minimum', () => {
		expect(eligibleRoots({ offsets: [0, -12], rootMin: 48, rootMax: 52, playableMin: 38 })).toEqual(
			[50, 51, 52]
		);
	});

	it('respects absolute MIDI limits', () => {
		expect(eligibleRoots({ offsets: [0, 12], rootMin: 110, rootMax: 127 })).toEqual([
			110, 111, 112, 113, 114, 115
		]);
		expect(eligibleRoots({ offsets: [0, -12], rootMin: 0, rootMax: 13 })).toEqual([12, 13]);
	});

	it('returns an empty list when no root fits', () => {
		expect(eligibleRoots({ offsets: [0, 24], rootMin: 60, rootMax: 62, playableMax: 70 })).toEqual(
			[]
		);
	});

	it('rejects invalid bounds and offsets', () => {
		expect(() => eligibleRoots({ offsets: [0], rootMin: 72, rootMax: 60 })).toThrow(/exceeds/);
		expect(() => eligibleRoots({ offsets: [0], rootMin: -1, rootMax: 60 })).toThrow(RangeError);
		expect(() => eligibleRoots({ offsets: [0], rootMin: 60, rootMax: 128 })).toThrow(RangeError);
		expect(() =>
			eligibleRoots({ offsets: [0], rootMin: 60, rootMax: 61, playableMin: 80, playableMax: 70 })
		).toThrow(/exceeds/);
		expect(() => eligibleRoots({ offsets: [], rootMin: 60, rootMax: 61 })).toThrow(RangeError);
		expect(() => eligibleRoots({ offsets: [0.5], rootMin: 60, rootMax: 61 })).toThrow(RangeError);
	});
});
