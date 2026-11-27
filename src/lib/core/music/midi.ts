/**
 * MIDI note utilities.
 *
 * Notes are integer MIDI numbers in 0–127 (C4 = 60, A4 = 69). Equal temperament; A4 = 440 Hz by
 * default. Note names are for display only and are never used as identifiers.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

export const MIDI_MIN = 0;
export const MIDI_MAX = 127;

/** Default practice root range (roadmap §3.1). */
export const DEFAULT_ROOT_MIN_MIDI = 48;
export const DEFAULT_ROOT_MAX_MIDI = 71;

export const DEFAULT_REFERENCE_HZ = 440;
const A4_MIDI = 69;

export function isMidiNote(value: unknown): value is number {
	return Number.isInteger(value) && (value as number) >= MIDI_MIN && (value as number) <= MIDI_MAX;
}

export function assertMidiNote(value: unknown, label = 'MIDI note'): asserts value is number {
	if (!isMidiNote(value)) {
		throw new RangeError(
			`${label} must be an integer between ${MIDI_MIN} and ${MIDI_MAX}, got ${String(value)}`
		);
	}
}

/** Transposes a note by a (possibly negative) number of semitones. Never clips. */
export function transpose(midi: number, semitones: number): number {
	assertMidiNote(midi);
	if (!Number.isInteger(semitones)) {
		throw new RangeError(`Semitones must be an integer, got ${String(semitones)}`);
	}
	const result = midi + semitones;
	assertMidiNote(result, `Transposed note (${midi} + ${semitones})`);
	return result;
}

/** Equal-tempered frequency in Hz: `reference * 2 ** ((midi - 69) / 12)`. */
export function midiToFrequency(midi: number, referenceHz = DEFAULT_REFERENCE_HZ): number {
	assertMidiNote(midi);
	if (!Number.isFinite(referenceHz) || referenceHz <= 0) {
		throw new RangeError(`Reference frequency must be positive, got ${String(referenceHz)}`);
	}
	return referenceHz * 2 ** ((midi - A4_MIDI) / 12);
}

const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

export interface NoteNameOptions {
	accidental?: 'sharp' | 'flat';
	/** Include the octave number (scientific pitch notation, C4 = 60). Default: true. */
	octave?: boolean;
}

/** Display name of a note, e.g. `C4`, `F♯3`, `B♭2`. */
export function midiToNoteName(midi: number, options: NoteNameOptions = {}): string {
	assertMidiNote(midi);
	const names = options.accidental === 'flat' ? FLAT_NAMES : SHARP_NAMES;
	const pitchClass = names[midi % 12];
	if (options.octave === false) return pitchClass;
	return `${pitchClass}${Math.floor(midi / 12) - 1}`;
}

export interface EligibleRootOptions {
	/** Semitone offsets of every note in the pattern, relative to the root (may be negative). */
	offsets: readonly number[];
	rootMin: number;
	rootMax: number;
	/** Lowest and highest playable notes. Default: the full MIDI range. */
	playableMin?: number;
	playableMax?: number;
}

/**
 * Roots in `[rootMin, rootMax]` for which every note of the pattern lies in the playable range.
 * Patterns are never clipped: a root is either fully playable or excluded.
 */
export function eligibleRoots(options: EligibleRootOptions): number[] {
	const { offsets, rootMin, rootMax } = options;
	const playableMin = options.playableMin ?? MIDI_MIN;
	const playableMax = options.playableMax ?? MIDI_MAX;

	assertMidiNote(rootMin, 'rootMin');
	assertMidiNote(rootMax, 'rootMax');
	assertMidiNote(playableMin, 'playableMin');
	assertMidiNote(playableMax, 'playableMax');
	if (rootMin > rootMax) throw new RangeError(`rootMin (${rootMin}) exceeds rootMax (${rootMax})`);
	if (playableMin > playableMax) {
		throw new RangeError(`playableMin (${playableMin}) exceeds playableMax (${playableMax})`);
	}
	if (offsets.length === 0) throw new RangeError('offsets must not be empty');
	for (const offset of offsets) {
		if (!Number.isInteger(offset)) throw new RangeError(`Offset must be an integer, got ${offset}`);
	}

	const low = Math.min(...offsets);
	const high = Math.max(...offsets);
	const roots: number[] = [];
	for (let root = rootMin; root <= rootMax; root++) {
		if (root + low >= playableMin && root + high <= playableMax) roots.push(root);
	}
	return roots;
}
