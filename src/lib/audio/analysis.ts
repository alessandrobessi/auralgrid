/**
 * Objective checks on rendered audio (AG-045; ADR 0015).
 *
 * These measurements support, but never replace, listening tests: they catch clipping, clicks
 * (sudden jumps in the waveform), notes that keep sounding, too much overlap between sequential
 * notes, and unpredictable loudness. They work on plain sample arrays, so they are unit-tested
 * with synthetic signals and run on offline renders of the real synth in the browser.
 */

export const toDb = (linear: number) => (linear <= 0 ? -Infinity : 20 * Math.log10(linear));

export function peak(samples: ArrayLike<number>, from = 0, to = samples.length): number {
	let max = 0;
	for (let i = Math.max(0, from); i < Math.min(samples.length, to); i++) {
		const value = Math.abs(samples[i]);
		if (value > max) max = value;
	}
	return max;
}

export function rms(samples: ArrayLike<number>, from = 0, to = samples.length): number {
	const start = Math.max(0, from);
	const end = Math.min(samples.length, to);
	if (end <= start) return 0;
	let sum = 0;
	for (let i = start; i < end; i++) sum += samples[i] * samples[i];
	return Math.sqrt(sum / (end - start));
}

/**
 * Click score: the largest second difference |x[n] − 2x[n−1] + x[n−2]| relative to the peak.
 * Smooth audio stays well below 0.5 (a triangle wave at 2 kHz and 48 kHz scores about 0.33);
 * an abrupt step or cut scores 1 or more.
 */
export function clickScore(samples: ArrayLike<number>): number {
	const top = peak(samples);
	if (top === 0) return 0;
	let max = 0;
	for (let i = 2; i < samples.length; i++) {
		const value = Math.abs(samples[i] - 2 * samples[i - 1] + samples[i - 2]);
		if (value > max) max = value;
	}
	return max / top;
}

export interface Rendered {
	samples: Float32Array;
	sampleRate: number;
}

export const at = (rendered: Rendered, seconds: number) =>
	Math.round(seconds * rendered.sampleRate);

/** RMS level in dBFS over `[startSec, startSec + windowSec)`. */
export function levelDb(rendered: Rendered, startSec: number, windowSec = 0.05): number {
	return toDb(rms(rendered.samples, at(rendered, startSec), at(rendered, startSec + windowSec)));
}

/** Quality thresholds for the audio check (initial values; see ADR 0015). */
export const AUDIO_LIMITS = {
	/** Highest sample, in dBFS: below full scale, so nothing clips. */
	maxPeakDb: -0.5,
	maxClickScore: 0.6,
	/** Level of the end of the render, in dBFS: every note has ended. */
	maxTailDb: -60,
	/** Level of a sequential note's tail when the next one starts, relative to its own level. */
	maxOverlapDb: -18,
	/** Loudness difference between a four-note chord and a single note. */
	maxChordLoudnessDb: 3,
	/** Deviation of the volume slider from its documented curve (gain = value²). */
	maxVolumeErrorDb: 0.5
} as const;
