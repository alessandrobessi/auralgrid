/**
 * Versioned catalog of musical structures (roadmap §3.2–§3.4).
 *
 * Identifiers are stable and are what the database stores; names and descriptions are display
 * text only. Any change to an existing entry's offsets or a removal requires a new
 * `CATALOG_VERSION`. Historical attempts store the version they were generated with.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

export const CATALOG_VERSION = '1.0.0';

export type StructureCategory = 'interval' | 'scale' | 'chord';

interface StructureBase<Id extends string> {
	readonly id: Id;
	readonly name: string;
	readonly description: string;
	/**
	 * Alternative identifiers that denote the same answer in this context. They are accepted by
	 * `resolve*Id` but never stored and never offered as separate answers.
	 */
	readonly aliases: readonly string[];
}

// ---------------------------------------------------------------------------------------------
// Intervals
// ---------------------------------------------------------------------------------------------

export const INTERVAL_IDS = [
	'P1',
	'm2',
	'M2',
	'm3',
	'M3',
	'P4',
	'TT',
	'P5',
	'm6',
	'M6',
	'm7',
	'M7',
	'P8'
] as const;
export type IntervalId = (typeof INTERVAL_IDS)[number];

export interface IntervalDefinition extends StructureBase<IntervalId> {
	readonly semitones: number;
}

export const INTERVALS: readonly IntervalDefinition[] = [
	{
		id: 'P1',
		name: 'Perfect unison',
		semitones: 0,
		aliases: [],
		description: 'Two notes at the same pitch; no distance between them.'
	},
	{
		id: 'm2',
		name: 'Minor second',
		semitones: 1,
		aliases: [],
		description: 'The smallest step in equal temperament; tense and close.'
	},
	{
		id: 'M2',
		name: 'Major second',
		semitones: 2,
		aliases: [],
		description: 'A whole tone; the first step of a major scale.'
	},
	{
		id: 'm3',
		name: 'Minor third',
		semitones: 3,
		aliases: [],
		description: 'The third that gives minor chords their colour.'
	},
	{
		id: 'M3',
		name: 'Major third',
		semitones: 4,
		aliases: [],
		description: 'The bright third of a major chord.'
	},
	{
		id: 'P4',
		name: 'Perfect fourth',
		semitones: 5,
		aliases: [],
		description: 'Open and stable; the inversion of a perfect fifth.'
	},
	{
		id: 'TT',
		name: 'Tritone',
		semitones: 6,
		aliases: ['A4', 'd5'],
		description:
			'Exactly half an octave. The augmented fourth and diminished fifth sound identical here, so they are one answer.'
	},
	{
		id: 'P5',
		name: 'Perfect fifth',
		semitones: 7,
		aliases: [],
		description: 'The most consonant interval after the octave.'
	},
	{
		id: 'm6',
		name: 'Minor sixth',
		semitones: 8,
		aliases: [],
		description: 'The inversion of a major third.'
	},
	{
		id: 'M6',
		name: 'Major sixth',
		semitones: 9,
		aliases: [],
		description: 'The inversion of a minor third.'
	},
	{
		id: 'm7',
		name: 'Minor seventh',
		semitones: 10,
		aliases: [],
		description: 'The seventh of dominant and minor seventh chords.'
	},
	{
		id: 'M7',
		name: 'Major seventh',
		semitones: 11,
		aliases: [],
		description: 'One semitone short of an octave, pulling upward.'
	},
	{
		id: 'P8',
		name: 'Perfect octave',
		semitones: 12,
		aliases: [],
		description: 'The same note name at double the frequency.'
	}
];

// ---------------------------------------------------------------------------------------------
// Scales
// ---------------------------------------------------------------------------------------------

export const SCALE_IDS = [
	'major',
	'natural-minor',
	'harmonic-minor',
	'melodic-minor',
	'major-pentatonic',
	'minor-pentatonic',
	'minor-blues',
	'major-blues',
	'dorian',
	'phrygian',
	'lydian',
	'mixolydian',
	'locrian'
] as const;
export type ScaleId = (typeof SCALE_IDS)[number];

export interface ScaleDefinition extends StructureBase<ScaleId> {
	/** Offsets within one octave, starting at 0. The upper tonic (12) is added during playback. */
	readonly offsets: readonly number[];
}

export const SCALES: readonly ScaleDefinition[] = [
	{
		id: 'major',
		name: 'Major (Ionian)',
		offsets: [0, 2, 4, 5, 7, 9, 11],
		aliases: ['ionian'],
		description: 'The reference seven-note scale: whole and half steps W-W-H-W-W-W-H.'
	},
	{
		id: 'natural-minor',
		name: 'Natural minor (Aeolian)',
		offsets: [0, 2, 3, 5, 7, 8, 10],
		aliases: ['aeolian'],
		description: 'Minor third, sixth, and seventh; the relative minor of the major scale.'
	},
	{
		id: 'harmonic-minor',
		name: 'Harmonic minor',
		offsets: [0, 2, 3, 5, 7, 8, 11],
		aliases: [],
		description:
			'Natural minor with a raised seventh, creating a wide step between the sixth and seventh.'
	},
	{
		id: 'melodic-minor',
		name: 'Melodic minor (jazz)',
		offsets: [0, 2, 3, 5, 7, 9, 11],
		aliases: [],
		description:
			'Minor third with major sixth and seventh. Played with the same notes in both directions (jazz melodic minor); the classical form descends as natural minor.'
	},
	{
		id: 'major-pentatonic',
		name: 'Major pentatonic',
		offsets: [0, 2, 4, 7, 9],
		aliases: [],
		description: 'Five notes of the major scale without the fourth and seventh.'
	},
	{
		id: 'minor-pentatonic',
		name: 'Minor pentatonic',
		offsets: [0, 3, 5, 7, 10],
		aliases: [],
		description: 'Five notes of the natural minor scale without the second and sixth.'
	},
	{
		id: 'minor-blues',
		name: 'Minor blues',
		offsets: [0, 3, 5, 6, 7, 10],
		aliases: [],
		description: 'Minor pentatonic with an added flattened fifth (the blue note).'
	},
	{
		id: 'major-blues',
		name: 'Major blues',
		offsets: [0, 2, 3, 4, 7, 9],
		aliases: [],
		description: 'Major pentatonic with an added minor third leading into the major third.'
	},
	{
		id: 'dorian',
		name: 'Dorian',
		offsets: [0, 2, 3, 5, 7, 9, 10],
		aliases: [],
		description: 'Minor mode with a major sixth.'
	},
	{
		id: 'phrygian',
		name: 'Phrygian',
		offsets: [0, 1, 3, 5, 7, 8, 10],
		aliases: [],
		description: 'Minor mode with a minor second directly above the root.'
	},
	{
		id: 'lydian',
		name: 'Lydian',
		offsets: [0, 2, 4, 6, 7, 9, 11],
		aliases: [],
		description: 'Major mode with a raised fourth.'
	},
	{
		id: 'mixolydian',
		name: 'Mixolydian',
		offsets: [0, 2, 4, 5, 7, 9, 10],
		aliases: [],
		description: 'Major mode with a minor seventh.'
	},
	{
		id: 'locrian',
		name: 'Locrian',
		offsets: [0, 1, 3, 5, 6, 8, 10],
		aliases: [],
		description: 'Mode with a minor second and a diminished fifth above the root.'
	}
];

// ---------------------------------------------------------------------------------------------
// Chords
// ---------------------------------------------------------------------------------------------

export const CHORD_IDS = [
	'maj',
	'min',
	'dim',
	'aug',
	'sus2',
	'sus4',
	'maj7',
	'min7',
	'dom7',
	'half-dim7',
	'dim7',
	'min-maj7'
] as const;
export type ChordId = (typeof CHORD_IDS)[number];

export interface ChordDefinition extends StructureBase<ChordId> {
	/** Root-position closed voicing as offsets from the root. */
	readonly offsets: readonly number[];
}

export const CHORDS: readonly ChordDefinition[] = [
	{
		id: 'maj',
		name: 'Major',
		offsets: [0, 4, 7],
		aliases: [],
		description: 'Root, major third, perfect fifth.'
	},
	{
		id: 'min',
		name: 'Minor',
		offsets: [0, 3, 7],
		aliases: [],
		description: 'Root, minor third, perfect fifth.'
	},
	{
		id: 'dim',
		name: 'Diminished',
		offsets: [0, 3, 6],
		aliases: [],
		description: 'Root, minor third, diminished fifth: two stacked minor thirds.'
	},
	{
		id: 'aug',
		name: 'Augmented',
		offsets: [0, 4, 8],
		aliases: [],
		description: 'Root, major third, augmented fifth: two stacked major thirds.'
	},
	{
		id: 'sus2',
		name: 'Suspended second',
		offsets: [0, 2, 7],
		aliases: [],
		description: 'The third replaced by a major second; neither major nor minor.'
	},
	{
		id: 'sus4',
		name: 'Suspended fourth',
		offsets: [0, 5, 7],
		aliases: [],
		description: 'The third replaced by a perfect fourth; neither major nor minor.'
	},
	{
		id: 'maj7',
		name: 'Major seventh',
		offsets: [0, 4, 7, 11],
		aliases: [],
		description: 'Major triad plus a major seventh.'
	},
	{
		id: 'min7',
		name: 'Minor seventh',
		offsets: [0, 3, 7, 10],
		aliases: [],
		description: 'Minor triad plus a minor seventh.'
	},
	{
		id: 'dom7',
		name: 'Dominant seventh',
		offsets: [0, 4, 7, 10],
		aliases: [],
		description: 'Major triad plus a minor seventh.'
	},
	{
		id: 'half-dim7',
		name: 'Half-diminished seventh',
		offsets: [0, 3, 6, 10],
		aliases: ['m7b5'],
		description: 'Diminished triad plus a minor seventh (minor seventh flat five).'
	},
	{
		id: 'dim7',
		name: 'Diminished seventh',
		offsets: [0, 3, 6, 9],
		aliases: [],
		description: 'Diminished triad plus a diminished seventh: three stacked minor thirds.'
	},
	{
		id: 'min-maj7',
		name: 'Minor major seventh',
		offsets: [0, 3, 7, 11],
		aliases: [],
		description: 'Minor triad plus a major seventh.'
	}
];

// ---------------------------------------------------------------------------------------------
// Lookup
// ---------------------------------------------------------------------------------------------

function indexById<T extends { id: string }>(items: readonly T[]): ReadonlyMap<string, T> {
	return new Map(items.map((item) => [item.id, item]));
}

function aliasIndex<T extends StructureBase<string>>(items: readonly T[]): ReadonlyMap<string, T> {
	return new Map(items.flatMap((item) => item.aliases.map((alias) => [alias, item] as const)));
}

const intervalsById = indexById(INTERVALS);
const scalesById = indexById(SCALES);
const chordsById = indexById(CHORDS);
const intervalAliases = aliasIndex(INTERVALS);
const scaleAliases = aliasIndex(SCALES);
const chordAliases = aliasIndex(CHORDS);

export function isIntervalId(value: string): value is IntervalId {
	return intervalsById.has(value);
}
export function isScaleId(value: string): value is ScaleId {
	return scalesById.has(value);
}
export function isChordId(value: string): value is ChordId {
	return chordsById.has(value);
}

export function getInterval(id: IntervalId): IntervalDefinition {
	return intervalsById.get(id)!;
}
export function getScale(id: ScaleId): ScaleDefinition {
	return scalesById.get(id)!;
}
export function getChord(id: ChordId): ChordDefinition {
	return chordsById.get(id)!;
}

/** Resolves a canonical ID or alias (e.g. `d5` → `TT`); `undefined` if unknown. */
export function resolveIntervalId(value: string): IntervalId | undefined {
	return (intervalsById.get(value) ?? intervalAliases.get(value))?.id;
}
/** Resolves a canonical ID or alias (e.g. `ionian` → `major`); `undefined` if unknown. */
export function resolveScaleId(value: string): ScaleId | undefined {
	return (scalesById.get(value) ?? scaleAliases.get(value))?.id;
}
/** Resolves a canonical ID or alias (e.g. `m7b5` → `half-dim7`); `undefined` if unknown. */
export function resolveChordId(value: string): ChordId | undefined {
	return (chordsById.get(value) ?? chordAliases.get(value))?.id;
}
