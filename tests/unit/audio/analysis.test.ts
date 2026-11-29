import { describe, expect, it } from 'vitest';
import { clickScore, levelDb, peak, rms, toDb } from '#lib/audio/analysis.js';

const RATE = 48_000;
const tone = (
	frequency: number,
	seconds: number,
	amplitude = 0.5,
	shape: 'sine' | 'triangle' = 'sine'
) =>
	Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => {
		const phase = (frequency * i) / RATE;
		return shape === 'sine'
			? amplitude * Math.sin(2 * Math.PI * phase)
			: amplitude * (4 * Math.abs(phase - Math.floor(phase + 0.5)) - 1);
	});

describe('audio analysis (AG-045)', () => {
	it('measures peak, RMS, and decibels', () => {
		const sine = tone(440, 1, 0.5);
		expect(peak(sine)).toBeCloseTo(0.5, 3);
		expect(rms(sine)).toBeCloseTo(0.5 / Math.SQRT2, 3);
		expect(toDb(1)).toBe(0);
		expect(toDb(0.5)).toBeCloseTo(-6.02, 2);
		expect(toDb(0)).toBe(-Infinity);
		expect(levelDb({ samples: sine, sampleRate: RATE }, 0.2, 0.1)).toBeCloseTo(
			toDb(0.5 / Math.SQRT2),
			1
		);
		expect(rms(sine, 10, 5)).toBe(0);
	});

	it('scores smooth waveforms low and abrupt cuts high', () => {
		expect(clickScore(tone(440, 0.2))).toBeLessThan(0.01);
		// Triangle corners at 2 kHz are sharp but legitimate.
		expect(clickScore(tone(2093, 0.2, 0.5, 'triangle'))).toBeLessThan(0.4);
		// A note cut off at its peak, then silence.
		const cut = tone(440, 0.2);
		const at = cut.findIndex((v, i) => i > 4000 && v > 0.49);
		cut.fill(0, at);
		expect(clickScore(cut)).toBeGreaterThan(0.9);
		// A DC step.
		const step = Float32Array.from({ length: 1000 }, (_, i) => (i < 500 ? 0 : 0.4));
		expect(clickScore(step)).toBeGreaterThan(0.9);
		expect(clickScore(new Float32Array(100))).toBe(0);
	});
});
