import { describe, expect, it } from 'vitest';
import { CHORDS, INTERVALS, SCALES } from '#lib/core/music/catalog.js';
import { MIDI_MAX, MIDI_MIN, eligibleRoots } from '#lib/core/music/midi.js';
import {
	chordPattern,
	intervalOffsets,
	intervalPattern,
	quarterNoteMs,
	scaleOffsets,
	scalePattern,
	sequentialPattern,
	simultaneousPattern,
	validatePattern,
	type AudioPattern,
	type IntervalPlayback,
	type ScaleDirection
} from '#lib/core/music/patterns.js';

const notesOf = (pattern: AudioPattern) => pattern.events.map((event) => event.midiNotes);

describe('timing', () => {
	it('derives the beat from the tempo', () => {
		expect(quarterNoteMs(100)).toBe(600);
		expect(quarterNoteMs(60)).toBe(1000);
		expect(quarterNoteMs(240)).toBe(250);
	});

	it('rejects tempos outside 40–240 BPM', () => {
		for (const tempo of [39, 241, 0, Number.NaN]) {
			expect(() => quarterNoteMs(tempo)).toThrow(RangeError);
		}
	});

	it('places sequential notes one beat apart with a short gap', () => {
		const pattern = sequentialPattern([60, 62, 64], { tempoBpm: 100 });
		expect(pattern.events.map((e) => [e.startMs, e.durationMs])).toEqual([
			[0, 540],
			[600, 540],
			[1200, 540]
		]);
		expect(pattern.durationMs).toBe(1740);
		for (let i = 1; i < pattern.events.length; i++) {
			const previous = pattern.events[i - 1];
			expect(previous.startMs + previous.durationMs).toBeLessThan(pattern.events[i].startMs);
		}
	});

	it('rounds timing to integer milliseconds at awkward tempos', () => {
		const pattern = sequentialPattern([60, 62, 64], { tempoBpm: 70 });
		for (const event of pattern.events) {
			expect(Number.isInteger(event.startMs)).toBe(true);
			expect(Number.isInteger(event.durationMs)).toBe(true);
		}
		expect(pattern.events.map((e) => e.startMs)).toEqual([0, 857, 1714]);
	});

	it('sustains simultaneous notes for two beats', () => {
		const pattern = simultaneousPattern([60, 64, 67], { tempoBpm: 100 });
		expect(pattern.events).toEqual([
			{ midiNotes: [60, 64, 67], startMs: 0, durationMs: 1200, velocity: 0.8 }
		]);
		expect(pattern.durationMs).toBe(1200);
	});

	it('applies instrument and velocity options', () => {
		const pattern = sequentialPattern([60], { instrument: 'piano', velocity: 0.5 });
		expect(pattern.instrument).toBe('piano');
		expect(pattern.events[0].velocity).toBe(0.5);
		expect(() => sequentialPattern([60], { velocity: 0 })).toThrow(RangeError);
		expect(() => sequentialPattern([60], { velocity: 1.2 })).toThrow(RangeError);
	});
});

describe('intervals', () => {
	it('plays ascending, descending ([root, root - distance]), and harmonic forms', () => {
		expect(notesOf(intervalPattern(60, 7, 'ascending'))).toEqual([[60], [67]]);
		expect(notesOf(intervalPattern(60, 7, 'descending'))).toEqual([[60], [53]]);
		expect(notesOf(intervalPattern(60, 7, 'harmonic'))).toEqual([[60, 67]]);
	});

	it('treats unison as two repeated notes melodically and one pitch harmonically', () => {
		expect(notesOf(intervalPattern(60, 0, 'ascending'))).toEqual([[60], [60]]);
		expect(notesOf(intervalPattern(60, 0, 'descending'))).toEqual([[60], [60]]);
		expect(notesOf(intervalPattern(60, 0, 'harmonic'))).toEqual([[60]]);
	});

	it('produces valid, correctly spaced patterns for every interval, playback, and eligible root', () => {
		const playbacks: IntervalPlayback[] = ['ascending', 'descending', 'harmonic'];
		for (const interval of INTERVALS) {
			for (const playback of playbacks) {
				const offsets = intervalOffsets(interval.semitones, playback);
				for (const root of eligibleRoots({ offsets, rootMin: 0, rootMax: 127 })) {
					const pattern = intervalPattern(root, interval.semitones, playback);
					expect(validatePattern(pattern)).toEqual([]);
					const notes = pattern.events.flatMap((e) => e.midiNotes);
					expect(notes[0]).toBe(root);
					expect(Math.abs(notes.at(-1)! - root)).toBe(interval.semitones);
				}
			}
		}
	});

	it('rejects intervals whose notes would leave the MIDI range instead of clipping', () => {
		expect(() => intervalPattern(120, 12, 'ascending')).toThrow(RangeError);
		expect(() => intervalPattern(5, 12, 'descending')).toThrow(RangeError);
		expect(() => intervalOffsets(13, 'ascending')).toThrow(RangeError);
		expect(() => intervalOffsets(-1, 'ascending')).toThrow(RangeError);
	});
});

describe('scales', () => {
	const major = [0, 2, 4, 5, 7, 9, 11];

	it('includes the upper tonic', () => {
		expect(scaleOffsets(major, 'ascending')).toEqual([0, 2, 4, 5, 7, 9, 11, 12]);
		expect(scaleOffsets(major, 'descending')).toEqual([12, 11, 9, 7, 5, 4, 2, 0]);
	});

	it('does not duplicate the turning note when playing up and down', () => {
		const both = scaleOffsets(major, 'both');
		expect(both).toEqual([0, 2, 4, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2, 0]);
		expect(both.filter((o) => o === 12)).toHaveLength(1);
		for (let i = 1; i < both.length; i++) expect(both[i]).not.toBe(both[i - 1]);
	});

	it('produces valid patterns spanning exactly one octave for every scale and direction', () => {
		const directions: ScaleDirection[] = ['ascending', 'descending', 'both'];
		for (const scale of SCALES) {
			for (const direction of directions) {
				const offsets = scaleOffsets(scale.offsets, direction);
				const roots = eligibleRoots({ offsets, rootMin: 0, rootMax: 127 });
				expect(roots[0]).toBe(MIDI_MIN);
				expect(roots.at(-1)).toBe(MIDI_MAX - 12);
				for (const root of roots) {
					const pattern = scalePattern(root, scale.offsets, direction);
					expect(validatePattern(pattern)).toEqual([]);
					const notes = pattern.events.map((e) => e.midiNotes[0]);
					expect(notes).toEqual(offsets.map((o) => root + o));
				}
				expect(scalePattern(60, scale.offsets, direction).events).toHaveLength(offsets.length);
			}
		}
	});

	it('rejects malformed scale offsets', () => {
		expect(() => scaleOffsets([2, 4], 'ascending')).toThrow(RangeError);
		expect(() => scaleOffsets([0, 4, 2], 'ascending')).toThrow(RangeError);
		expect(() => scaleOffsets([0, 12], 'ascending')).toThrow(RangeError);
		expect(() => scalePattern(120, major, 'ascending')).toThrow(RangeError);
	});
});

describe('chords', () => {
	it('plays every chord as one simultaneous root-position event within bounds', () => {
		for (const chord of CHORDS) {
			for (const root of eligibleRoots({ offsets: chord.offsets, rootMin: 0, rootMax: 127 })) {
				const pattern = chordPattern(root, chord.offsets);
				expect(validatePattern(pattern)).toEqual([]);
				expect(pattern.events).toHaveLength(1);
				expect(pattern.events[0].midiNotes).toEqual(chord.offsets.map((o) => root + o));
			}
		}
	});

	it('rejects chords that would exceed the MIDI range', () => {
		expect(() => chordPattern(125, [0, 4, 7])).toThrow(RangeError);
	});
});

describe('determinism and validation', () => {
	it('returns identical patterns for identical input (replays never change)', () => {
		expect(scalePattern(62, [0, 2, 3, 5, 7, 9, 10], 'both', { tempoBpm: 133 })).toEqual(
			scalePattern(62, [0, 2, 3, 5, 7, 9, 10], 'both', { tempoBpm: 133 })
		);
		expect(chordPattern(55, [0, 3, 6, 10])).toEqual(chordPattern(55, [0, 3, 6, 10]));
	});

	it('reports structural problems', () => {
		const bad: AudioPattern = {
			instrument: 'synth',
			events: [
				{ midiNotes: [60, 128], startMs: -1, durationMs: 0, velocity: 2 },
				{ midiNotes: [], startMs: 0, durationMs: 100, velocity: 0.5 }
			],
			durationMs: 5
		};
		const problems = validatePattern(bad);
		expect(problems).toEqual(
			expect.arrayContaining([
				'event 0: start must be non-negative',
				'event 0: duration must be positive',
				'event 0: velocity must be in (0, 1]',
				'event 0: invalid MIDI note 128',
				'event 1: no notes'
			])
		);
		expect(validatePattern({ instrument: 'synth', events: [], durationMs: 0 })).toContain(
			'pattern has no events'
		);
	});
});
