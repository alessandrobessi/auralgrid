/**
 * Audio pattern builder (roadmap §3, §5).
 *
 * Builds declarative, timed note events from musical structures. Patterns are plain data: the
 * browser audio engine plays them, the server will persist them as question snapshots, and the
 * same input always produces the same pattern (replays are identical).
 *
 * Timing is in integer milliseconds relative to the start of the pattern. Patterns are never
 * clipped: an out-of-range note is an error, because clipping would change the structure.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

import { assertMidiNote, isMidiNote } from './midi.js';

export const PATTERN_BUILDER_VERSION = '1.0.0';

export type InstrumentId = 'synth' | 'piano';

export interface AudioEvent {
	/** Notes sounding together; one entry for a melodic note, several for a chord. */
	midiNotes: number[];
	startMs: number;
	durationMs: number;
	/** Normalized 0..1. */
	velocity: number;
}

export interface AudioPattern {
	instrument: InstrumentId;
	events: AudioEvent[];
	/** End of the last event (start + duration), excluding the instrument's release tail. */
	durationMs: number;
}

export const TEMPO_MIN_BPM = 40;
export const TEMPO_MAX_BPM = 240;
export const DEFAULT_TEMPO_BPM = 100;
export const DEFAULT_VELOCITY = 0.8;
/** Fraction of a beat a melodic note sounds, leaving a short gap before the next onset. */
export const MELODIC_NOTE_LENGTH = 0.9;
/** Length of a sustained chord or harmonic interval, in beats. */
export const HARMONIC_DURATION_BEATS = 2;

export interface PatternOptions {
	tempoBpm?: number;
	instrument?: InstrumentId;
	velocity?: number;
}

export type IntervalPlayback = 'ascending' | 'descending' | 'harmonic';
export type ScaleDirection = 'ascending' | 'descending' | 'both';

interface ResolvedOptions {
	beatMs: number;
	instrument: InstrumentId;
	velocity: number;
}

function resolveOptions(options: PatternOptions): ResolvedOptions {
	const tempoBpm = options.tempoBpm ?? DEFAULT_TEMPO_BPM;
	const velocity = options.velocity ?? DEFAULT_VELOCITY;
	return {
		beatMs: quarterNoteMs(tempoBpm),
		instrument: options.instrument ?? 'synth',
		velocity: assertVelocity(velocity)
	};
}

function assertVelocity(velocity: number): number {
	if (!Number.isFinite(velocity) || velocity <= 0 || velocity > 1) {
		throw new RangeError(`Velocity must be in (0, 1], got ${String(velocity)}`);
	}
	return velocity;
}

/** Duration of one beat (quarter note) in ms: `60000 / tempoBpm`. */
export function quarterNoteMs(tempoBpm: number): number {
	if (!Number.isFinite(tempoBpm) || tempoBpm < TEMPO_MIN_BPM || tempoBpm > TEMPO_MAX_BPM) {
		throw new RangeError(
			`Tempo must be between ${TEMPO_MIN_BPM} and ${TEMPO_MAX_BPM} BPM, got ${String(tempoBpm)}`
		);
	}
	return 60000 / tempoBpm;
}

function finish(instrument: InstrumentId, events: AudioEvent[]): AudioPattern {
	const pattern: AudioPattern = {
		instrument,
		events,
		durationMs: Math.max(...events.map((event) => event.startMs + event.durationMs))
	};
	assertValidPattern(pattern);
	return pattern;
}

/** One note per beat. */
export function sequentialPattern(notes: readonly number[], options: PatternOptions = {}) {
	const { beatMs, instrument, velocity } = resolveOptions(options);
	if (notes.length === 0) throw new RangeError('A pattern needs at least one note');
	notes.forEach((note) => assertMidiNote(note));
	const durationMs = Math.round(beatMs * MELODIC_NOTE_LENGTH);
	return finish(
		instrument,
		notes.map((note, index) => ({
			midiNotes: [note],
			startMs: Math.round(index * beatMs),
			durationMs,
			velocity
		}))
	);
}

/** All notes together, sustained for `HARMONIC_DURATION_BEATS`. */
export function simultaneousPattern(notes: readonly number[], options: PatternOptions = {}) {
	const { beatMs, instrument, velocity } = resolveOptions(options);
	if (notes.length === 0) throw new RangeError('A pattern needs at least one note');
	notes.forEach((note) => assertMidiNote(note));
	return finish(instrument, [
		{
			midiNotes: [...notes],
			startMs: 0,
			durationMs: Math.round(beatMs * HARMONIC_DURATION_BEATS),
			velocity
		}
	]);
}

/**
 * Note offsets (relative to the root) that an interval pattern will sound. Used both to build
 * the pattern and to compute eligible roots before generating it.
 *
 * Descending playback is `[root, root - distance]`. Unison is two repeated notes when melodic
 * and a single sounding pitch when harmonic.
 */
export function intervalOffsets(semitones: number, playback: IntervalPlayback): number[] {
	if (!Number.isInteger(semitones) || semitones < 0 || semitones > 12) {
		throw new RangeError(`Simple interval must be 0–12 semitones, got ${String(semitones)}`);
	}
	switch (playback) {
		case 'ascending':
			return [0, semitones];
		case 'descending':
			return [0, -semitones];
		case 'harmonic':
			return semitones === 0 ? [0] : [0, semitones];
	}
}

export function intervalPattern(
	rootMidi: number,
	semitones: number,
	playback: IntervalPlayback,
	options: PatternOptions = {}
): AudioPattern {
	assertMidiNote(rootMidi, 'Root');
	const notes = intervalOffsets(semitones, playback).map((offset) => rootMidi + offset);
	return playback === 'harmonic'
		? simultaneousPattern(notes, options)
		: sequentialPattern(notes, options);
}

/**
 * Note offsets of a full-octave scale performance, including the upper tonic (12). For `both`,
 * the top note is played once (no duplicated turning note).
 */
export function scaleOffsets(offsets: readonly number[], direction: ScaleDirection): number[] {
	if (offsets.length === 0 || offsets[0] !== 0) {
		throw new RangeError('Scale offsets must start at 0');
	}
	if (!offsets.every((o, i) => Number.isInteger(o) && o < 12 && (i === 0 || o > offsets[i - 1]))) {
		throw new RangeError('Scale offsets must be strictly ascending integers below 12');
	}
	const ascending = [...offsets, 12];
	const descending = [...ascending].reverse();
	switch (direction) {
		case 'ascending':
			return ascending;
		case 'descending':
			return descending;
		case 'both':
			return [...ascending, ...descending.slice(1)];
	}
}

export function scalePattern(
	rootMidi: number,
	offsets: readonly number[],
	direction: ScaleDirection,
	options: PatternOptions = {}
): AudioPattern {
	assertMidiNote(rootMidi, 'Root');
	return sequentialPattern(
		scaleOffsets(offsets, direction).map((offset) => rootMidi + offset),
		options
	);
}

export type ChordArrangement = 'harmonic' | 'arpeggio-up' | 'arpeggio-down';

/**
 * Root-position chord: all notes together (`harmonic`, the default) or one note per beat from the
 * root up (`arpeggio-up`) or from the top note down (`arpeggio-down`).
 */
export function chordPattern(
	rootMidi: number,
	offsets: readonly number[],
	options: PatternOptions = {},
	arrangement: ChordArrangement = 'harmonic'
): AudioPattern {
	assertMidiNote(rootMidi, 'Root');
	if (offsets.length === 0) throw new RangeError('A chord needs at least one note');
	const notes = offsets.map((offset) => rootMidi + offset);
	switch (arrangement) {
		case 'harmonic':
			return simultaneousPattern(notes, options);
		case 'arpeggio-up':
			return sequentialPattern(notes, options);
		case 'arpeggio-down':
			return sequentialPattern([...notes].reverse(), options);
	}
}

/**
 * A chord progression: each chord (bass plus upper voices, absolute MIDI notes) sounds together
 * for `PROGRESSION_CHORD_BEATS` beats, with a short gap before the next chord.
 */
export const PROGRESSION_CHORD_BEATS = 2;

export function progressionPattern(
	chords: readonly (readonly number[])[],
	options: PatternOptions = {}
): AudioPattern {
	const { beatMs, instrument, velocity } = resolveOptions(options);
	if (chords.length === 0) throw new RangeError('A progression needs at least one chord');
	chords.forEach((chord) => chord.forEach((note) => assertMidiNote(note)));
	const chordMs = beatMs * PROGRESSION_CHORD_BEATS;
	return finish(
		instrument,
		chords.map((notes, index) => ({
			midiNotes: [...notes],
			startMs: Math.round(index * chordMs),
			durationMs: Math.round(chordMs * MELODIC_NOTE_LENGTH),
			velocity
		}))
	);
}

/** Returns every structural problem with a pattern; an empty list means it is valid. */
export function validatePattern(pattern: AudioPattern): string[] {
	const problems: string[] = [];
	if (pattern.instrument !== 'synth' && pattern.instrument !== 'piano') {
		problems.push(`unknown instrument ${String(pattern.instrument)}`);
	}
	if (pattern.events.length === 0) problems.push('pattern has no events');
	let end = 0;
	pattern.events.forEach((event, index) => {
		const where = `event ${index}`;
		if (!Number.isFinite(event.startMs) || event.startMs < 0) {
			problems.push(`${where}: start must be non-negative`);
		}
		if (!Number.isFinite(event.durationMs) || event.durationMs <= 0) {
			problems.push(`${where}: duration must be positive`);
		}
		if (!Number.isFinite(event.velocity) || event.velocity <= 0 || event.velocity > 1) {
			problems.push(`${where}: velocity must be in (0, 1]`);
		}
		if (event.midiNotes.length === 0) problems.push(`${where}: no notes`);
		for (const note of event.midiNotes) {
			if (!isMidiNote(note)) problems.push(`${where}: invalid MIDI note ${String(note)}`);
		}
		end = Math.max(end, event.startMs + event.durationMs);
	});
	if (pattern.events.length > 0 && pattern.durationMs !== end) {
		problems.push(`durationMs ${pattern.durationMs} does not match the last event end ${end}`);
	}
	return problems;
}

export function assertValidPattern(pattern: AudioPattern): void {
	const problems = validatePattern(pattern);
	if (problems.length > 0) throw new RangeError(`Invalid audio pattern: ${problems.join('; ')}`);
}
