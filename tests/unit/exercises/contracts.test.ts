import { describe, expect, it } from 'vitest';
import { parseExerciseConfig } from '#lib/contracts/exercise-config.js';
import { answerSubmissionSchema, createSessionRequestSchema } from '#lib/contracts/api.js';
import { presetConfig } from './fixtures.js';

const valid = () => presetConfig('basic-intervals');

function problemsOf(input: unknown): string[] {
	const result = parseExerciseConfig(input);
	return result.success ? [] : result.problems;
}

describe('parseExerciseConfig', () => {
	it('accepts preset configurations', () => {
		expect(parseExerciseConfig(valid())).toEqual({ success: true, config: valid() });
		expect(parseExerciseConfig(presetConfig('all-simple-intervals')).success).toBe(true);
	});

	it('rejects unknown, duplicate, and too few answer options', () => {
		expect(problemsOf({ ...valid(), answerPool: ['m3', 'X9'] }).join()).toMatch(/unsupported.*X9/);
		expect(problemsOf({ ...valid(), answerPool: ['m3', 'm3'] }).join()).toMatch(/duplicates/);
		expect(problemsOf({ ...valid(), answerPool: ['m3'] }).join()).toMatch(/answerPool/);
		expect(problemsOf({ ...valid(), answerPool: ['maj', 'min'] }).join()).toMatch(/unsupported/);
	});

	it('rejects playback modes that the category or exercise does not support', () => {
		expect(problemsOf({ ...valid(), playback: 'both' }).length).toBeGreaterThan(0);
		expect(problemsOf({ ...valid(), playback: 'arpeggio-up' }).length).toBeGreaterThan(0);
	});

	it('rejects harmonic unison', () => {
		expect(
			problemsOf({ ...valid(), answerPool: ['P1', 'P5'], playback: 'harmonic' }).join()
		).toMatch(/Unison/);
		expect(
			parseExerciseConfig({ ...valid(), answerPool: ['P1', 'P5'], playback: 'mixed' }).success
		).toBe(true);
	});

	it('rejects invalid root ranges and fixed roots', () => {
		expect(problemsOf({ ...valid(), rootMinMidi: 72, rootMaxMidi: 60 }).join()).toMatch(/exceed/);
		expect(problemsOf({ ...valid(), rootMinMidi: 10 }).join()).toMatch(/root range/);
		expect(problemsOf({ ...valid(), rootMaxMidi: 128 }).length).toBeGreaterThan(0);
		expect(problemsOf({ ...valid(), rootMode: 'fixed' }).join()).toMatch(/fixedRootMidi/);
		expect(problemsOf({ ...valid(), rootMode: 'fixed', fixedRootMidi: 40 }).join()).toMatch(
			/fixedRootMidi/
		);
		expect(problemsOf({ ...valid(), fixedRootMidi: 60 }).join()).toMatch(/only allowed/);
		expect(parseExerciseConfig({ ...valid(), rootMode: 'fixed', fixedRootMidi: 60 }).success).toBe(
			true
		);
	});

	it('rejects roots where a pattern would leave the playable range', () => {
		const high = { ...valid(), rootMinMidi: 100, rootMaxMidi: 108 };
		expect(problemsOf(high).join()).toMatch(/does not fit/);
	});

	it('rejects invalid tempos, counts, instruments, modes, and extra fields', () => {
		expect(problemsOf({ ...valid(), tempoBpm: 39 }).length).toBeGreaterThan(0);
		expect(problemsOf({ ...valid(), tempoBpm: 241 }).length).toBeGreaterThan(0);
		expect(problemsOf({ ...valid(), questionCount: 15 }).length).toBeGreaterThan(0);
		expect(problemsOf({ ...valid(), instrument: 'piano' }).join()).toMatch(/synthesized/);
		expect(problemsOf({ ...valid(), mode: 'assessment' }).join()).toMatch(/not available/);
		expect(problemsOf({ ...valid(), unexpected: true }).length).toBeGreaterThan(0);
		expect(problemsOf({ ...valid(), exerciseId: 'nope' }).join()).toMatch(/Unknown exercise/);
		expect(problemsOf(null).length).toBeGreaterThan(0);
	});

	it('accepts unlimited sessions', () => {
		expect(parseExerciseConfig({ ...valid(), questionCount: null }).success).toBe(true);
	});
});

describe('request schemas', () => {
	it('requires a UUID request ID for session creation', () => {
		expect(createSessionRequestSchema.safeParse({ requestId: 'x', config: {} }).success).toBe(
			false
		);
		expect(
			createSessionRequestSchema.safeParse({
				requestId: '0b5f6b2e-3a43-4a5b-9a3f-1c2d3e4f5a6b',
				config: {}
			}).success
		).toBe(true);
	});

	it('validates answer submissions', () => {
		const ok = { questionId: 'q', selectedAnswer: 'm3', responseTimeMs: null, replayCount: 0 };
		expect(answerSubmissionSchema.safeParse(ok).success).toBe(true);
		expect(answerSubmissionSchema.safeParse({ ...ok, replayCount: -1 }).success).toBe(false);
		expect(answerSubmissionSchema.safeParse({ ...ok, responseTimeMs: 1.5 }).success).toBe(false);
		expect(answerSubmissionSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
	});
});
