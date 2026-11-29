/**
 * The audio check (AG-045; ADR 0015): a fixed battery of patterns rendered offline through the
 * real synth chain and measured against `AUDIO_LIMITS`. The same cases can be played aloud for
 * the manual listening test. The renderer is injected, so the evaluation logic is testable
 * without Web Audio.
 */

import { CHORDS, SCALES, INTERVALS } from '#lib/core/music/catalog.js';
import {
	chordPattern,
	intervalPattern,
	progressionPattern,
	scalePattern,
	sequentialPattern,
	type AudioPattern
} from '#lib/core/music/patterns.js';
import { getProgression, voiceProgression } from '#lib/core/music/progressions.js';
import { AUDIO_LIMITS, clickScore, levelDb, peak, toDb, type Rendered } from './analysis.js';

export type Renderer = (pattern: AudioPattern, volume?: number) => Promise<Rendered>;

export interface Metric {
	name: string;
	value: number;
	limit: number;
	/** `max`: the value must not exceed the limit. */
	pass: boolean;
	unit: string;
}

export interface CaseResult {
	id: string;
	label: string;
	pattern: AudioPattern;
	metrics: Metric[];
	pass: boolean;
}

const chord = (id: string) => CHORDS.find((c) => c.id === id)!.offsets;
const scale = (id: string) => SCALES.find((s) => s.id === id)!.offsets;
const interval = (id: string) => INTERVALS.find((i) => i.id === id)!.semitones;

/** Patterns listened to and measured. Representative of every exercise and the extremes. */
export const AUDIO_CASES: { id: string; label: string; pattern: AudioPattern }[] = [
	{ id: 'single-a4', label: 'Single note A4', pattern: sequentialPattern([69]) },
	{ id: 'highest-c7', label: 'High note C7', pattern: sequentialPattern([96]) },
	{ id: 'lowest-c2', label: 'Low note C2', pattern: sequentialPattern([36]) },
	{
		id: 'interval-up',
		label: 'Minor third, ascending',
		pattern: intervalPattern(60, interval('m3'), 'ascending')
	},
	{
		id: 'interval-harmonic',
		label: 'Perfect fifth, harmonic',
		pattern: intervalPattern(60, interval('P5'), 'harmonic')
	},
	{
		id: 'scale-fast',
		label: 'Major scale up and down at 240 BPM',
		pattern: scalePattern(60, scale('major'), 'both', { tempoBpm: 240 })
	},
	{
		id: 'chord-low',
		label: 'Dominant seventh chord, low (C3)',
		pattern: chordPattern(48, chord('dom7'))
	},
	{
		id: 'chord-high',
		label: 'Major seventh chord, high (B4)',
		pattern: chordPattern(71, chord('maj7'))
	},
	{
		id: 'progression',
		label: 'Progression I–V–vi–IV in C (bass and three voices)',
		pattern: progressionPattern(
			voiceProgression(getProgression('I-V-vi-IV')!).map((chord) => chord.map((o) => 60 + o))
		)
	},
	{
		id: 'arpeggio',
		label: 'Minor seventh arpeggio down',
		pattern: chordPattern(60, chord('min7'), {}, 'arpeggio-down')
	}
];

function metric(name: string, value: number, limit: number, unit: string): Metric {
	return { name, value, limit, unit, pass: value <= limit };
}

/** Overlap: level of each sequential note when the next starts, relative to its sustain level. */
async function overlapDb(render: Renderer, pattern: AudioPattern, offsetSec: number) {
	let worst = -Infinity;
	for (let i = 0; i + 1 < pattern.events.length; i++) {
		const event = pattern.events[i];
		const alone = await render({ ...pattern, events: [event] }, 1);
		const sustain = levelDb(alone, offsetSec + event.startMs / 1000 + 0.1, 0.05);
		const next = levelDb(alone, offsetSec + pattern.events[i + 1].startMs / 1000, 0.03);
		worst = Math.max(worst, next - sustain);
	}
	return worst;
}

export async function runAudioCheck(render: Renderer, offsetSec: number): Promise<CaseResult[]> {
	const limits = AUDIO_LIMITS;
	const results: CaseResult[] = [];
	for (const { id, label, pattern } of AUDIO_CASES) {
		// Full volume: the worst case for clipping.
		const rendered = await render(pattern, 1);
		const tailStart = rendered.samples.length - Math.round(0.05 * rendered.sampleRate);
		const metrics = [
			metric('Peak level', toDb(peak(rendered.samples)), limits.maxPeakDb, 'dBFS'),
			metric('Click score', clickScore(rendered.samples), limits.maxClickScore, ''),
			metric('End level', toDb(peak(rendered.samples, tailStart)), limits.maxTailDb, 'dBFS')
		];
		if (pattern.events.length > 1 && pattern.events.every((e) => e.midiNotes.length === 1)) {
			metrics.push(
				metric(
					'Overlap at next note',
					await overlapDb(render, pattern, offsetSec),
					limits.maxOverlapDb,
					'dB'
				)
			);
		}
		results.push({ id, label, pattern, metrics, pass: metrics.every((m) => m.pass) });
	}

	// Loudness: a four-note chord should not be much louder than a single note.
	const single = await render(sequentialPattern([60]), 1);
	const four = await render(chordPattern(60, chord('dom7')), 1);
	const sustain = (r: Rendered) => levelDb(r, offsetSec + 0.15, 0.2);
	const loudness = metric(
		'Chord minus single note',
		Math.abs(sustain(four) - sustain(single)),
		limits.maxChordLoudnessDb,
		'dB'
	);
	results.push({
		id: 'loudness',
		label: 'Chord loudness matches single notes',
		pattern: chordPattern(60, chord('dom7')),
		metrics: [loudness],
		pass: loudness.pass
	});

	// Volume: the slider follows gain = value², so halving it lowers the level by about 12 dB.
	const reference = sustain(await render(sequentialPattern([60]), 1));
	const volumeMetrics: Metric[] = [];
	for (const value of [0.75, 0.5, 0.25]) {
		const measured = sustain(await render(sequentialPattern([60]), value)) - reference;
		const expected = toDb(value * value);
		volumeMetrics.push(
			metric(`Volume ${value}: error`, Math.abs(measured - expected), limits.maxVolumeErrorDb, 'dB')
		);
	}
	results.push({
		id: 'volume',
		label: 'Volume slider follows its curve',
		pattern: sequentialPattern([60]),
		metrics: volumeMetrics,
		pass: volumeMetrics.every((m) => m.pass)
	});
	return results;
}
