/**
 * Chord progressions (ADR 0017): common diatonic progressions in major and minor keys, written as
 * Roman numerals, and a deterministic voice-leading routine that turns them into playable chords.
 *
 * - Major keys use the diatonic triads I ii iii IV V vi vii°.
 * - Minor keys use i ii° III iv V VI VII, with the major V of harmonic minor.
 * - Each chord is a bass note (the chord root, in the octave below the tonic) plus three upper
 *   voices. The upper voices move to the nearest position of the next chord (smallest total
 *   movement), as a pianist would play them, so progressions sound connected rather than
 *   jumping between root positions.
 *
 * Pure module: no Svelte, audio, database, or browser imports.
 */

export const PROGRESSION_IDS = [
	'I-IV-V-I',
	'I-V-vi-IV',
	'I-vi-IV-V',
	'ii-V-I',
	'I-IV-I-V',
	'vi-IV-I-V',
	'i-iv-V-i',
	'i-VI-III-VII',
	'i-VII-VI-V',
	'i-iv-VII-III'
] as const;
export type ProgressionId = (typeof PROGRESSION_IDS)[number];

type Quality = 'maj' | 'min' | 'dim';

/** Triad intervals above the chord root. */
const TRIADS: Record<Quality, readonly [number, number, number]> = {
	maj: [0, 4, 7],
	min: [0, 3, 7],
	dim: [0, 3, 6]
};

/** Roman numeral → semitones above the tonic and quality. */
const NUMERALS: Record<string, { degree: number; quality: Quality }> = {
	// Major key
	I: { degree: 0, quality: 'maj' },
	ii: { degree: 2, quality: 'min' },
	iii: { degree: 4, quality: 'min' },
	IV: { degree: 5, quality: 'maj' },
	V: { degree: 7, quality: 'maj' },
	vi: { degree: 9, quality: 'min' },
	'vii°': { degree: 11, quality: 'dim' },
	// Minor key (harmonic minor V)
	i: { degree: 0, quality: 'min' },
	'ii°': { degree: 2, quality: 'dim' },
	III: { degree: 3, quality: 'maj' },
	iv: { degree: 5, quality: 'min' },
	VI: { degree: 8, quality: 'maj' },
	VII: { degree: 10, quality: 'maj' }
};

export interface ProgressionDefinition {
	readonly id: ProgressionId;
	/** Display label: the numerals, e.g. "I–V–vi–IV". */
	readonly name: string;
	readonly key: 'major' | 'minor';
	readonly numerals: readonly string[];
	readonly description: string;
	/** Common names (display only). */
	readonly aliases: readonly string[];
}

const progression = (
	id: ProgressionId,
	key: 'major' | 'minor',
	description: string,
	aliases: string[] = []
): ProgressionDefinition => {
	const numerals = id.split('-');
	return { id, name: numerals.join('–'), key, numerals, description, aliases };
};

export const PROGRESSIONS: readonly ProgressionDefinition[] = [
	progression(
		'I-IV-V-I',
		'major',
		'Tonic, subdominant, dominant, back home: the most basic cadence.',
		['basic cadence']
	),
	progression(
		'I-V-vi-IV',
		'major',
		'Tonic, dominant, relative minor, subdominant: countless pop songs.',
		['pop progression', 'axis progression']
	),
	progression(
		'I-vi-IV-V',
		'major',
		'Tonic, relative minor, subdominant, dominant: the 1950s ballad loop.',
		['doo-wop progression', '50s progression']
	),
	progression('ii-V-I', 'major', 'Supertonic, dominant, tonic: the core cadence of jazz harmony.', [
		'two-five-one'
	]),
	progression(
		'I-IV-I-V',
		'major',
		'Tonic and subdominant alternate before the dominant turns back.',
		['tonic-subdominant-dominant']
	),
	progression(
		'vi-IV-I-V',
		'major',
		'The pop progression started on the relative minor: darker, same chords.',
		['sensitive female progression']
	),
	progression(
		'i-iv-V-i',
		'minor',
		'Minor tonic, minor subdominant, major dominant (harmonic minor), home.',
		['minor cadence']
	),
	progression(
		'i-VI-III-VII',
		'minor',
		'Minor tonic, then three major chords: a dramatic, cinematic loop.',
		['epic progression']
	),
	progression('i-VII-VI-V', 'minor', 'A descending bass from the tonic to the major dominant.', [
		'Andalusian cadence'
	]),
	progression(
		'i-iv-VII-III',
		'minor',
		'Minor tonic, subdominant, then the relative major through its dominant.',
		['minor circle progression']
	)
];

export function getProgression(id: string): ProgressionDefinition | undefined {
	return PROGRESSIONS.find((p) => p.id === id);
}

export function isProgressionId(id: string): id is ProgressionId {
	return (PROGRESSION_IDS as readonly string[]).includes(id);
}

/** Chord roots (semitones above the tonic) and qualities of a progression. */
export function progressionChords(definition: ProgressionDefinition) {
	return definition.numerals.map((numeral) => {
		const chord = NUMERALS[numeral];
		if (!chord) throw new RangeError(`Unknown numeral ${numeral}`);
		return chord;
	});
}

const permutations3 = (values: readonly number[]): number[][] => [
	[values[0], values[1], values[2]],
	[values[1], values[2], values[0]],
	[values[2], values[0], values[1]]
];

/**
 * Voices a progression relative to the tonic (0). Returns one array per chord: the bass note
 * followed by three ascending upper voices. Upper voices stay within [-2, 19] semitones of the
 * tonic; the bass is the chord root below the tonic, at least a fourth under the upper voices.
 */
export function voiceProgression(definition: ProgressionDefinition): number[][] {
	const voicings: number[][] = [];
	let previous: number[] | null = null;
	for (const { degree, quality } of progressionChords(definition)) {
		const pitchClasses = TRIADS[quality].map((interval) => (degree + interval) % 12);
		// Every close-position inversion, at every octave that keeps the voices in range.
		const candidates: number[][] = [];
		for (const order of permutations3(pitchClasses)) {
			for (let octave = -12; octave <= 12; octave += 12) {
				const voices = [order[0] + octave];
				for (const pc of order.slice(1)) {
					let note = pc + octave;
					while (note <= voices[voices.length - 1]) note += 12;
					voices.push(note);
				}
				if (voices[0] >= -2 && voices[2] <= 19) candidates.push(voices);
			}
		}
		const cost = (voices: number[]) =>
			previous
				? voices.reduce((sum, note, i) => sum + Math.abs(note - previous![i]), 0)
				: // First chord: the position whose lowest voice is nearest the chord root (near the tonic).
					Math.abs(voices[0] - (degree <= 7 ? degree : degree - 12)) * 10 + voices[0];
		candidates.sort((a, b) => cost(a) - cost(b) || a[0] - b[0]);
		const upper = candidates[0];
		previous = upper;
		// Bass: the chord root below the tonic, at least a fourth under the upper voices.
		let bass = degree - 12;
		while (bass > upper[0] - 5) bass -= 12;
		voicings.push([bass, ...upper]);
	}
	return voicings;
}
