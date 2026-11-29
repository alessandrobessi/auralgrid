/**
 * Runtime validation of exercise configurations at the server boundary (roadmap §4.1, §4.2).
 *
 * Zod checks the shape; `validateExerciseConfig` then checks the semantics (supported options,
 * playback, playable roots). Both must pass before a session is created.
 */

import { z } from 'zod';
import { validateExerciseConfig } from '#lib/core/exercises/registry.js';
import type { ExerciseConfig } from '#lib/core/exercises/types.js';

const midi = z.int().min(0).max(127);

const common = {
	exerciseId: z.string().min(1).max(64),
	answerPool: z.array(z.string().min(1).max(32)).min(2).max(64),
	rootMinMidi: midi,
	rootMaxMidi: midi,
	rootMode: z.enum(['fixed', 'random']),
	fixedRootMidi: midi.optional(),
	instrument: z.enum(['synth', 'piano']),
	tempoBpm: z.int().min(40).max(240),
	questionCount: z.union([z.literal(10), z.literal(20), z.literal(50), z.null()]),
	mode: z.enum(['practice', 'assessment', 'adaptive']),
	presetId: z.string().min(1).max(64).optional()
};

export const exerciseConfigSchema = z.discriminatedUnion('category', [
	z.strictObject({
		...common,
		category: z.literal('interval'),
		playback: z.enum(['ascending', 'descending', 'harmonic', 'mixed'])
	}),
	z.strictObject({
		...common,
		category: z.literal('scale'),
		playback: z.enum(['ascending', 'descending', 'both', 'mixed'])
	}),
	z.strictObject({
		...common,
		category: z.literal('chord'),
		playback: z.enum(['harmonic', 'arpeggio-up', 'arpeggio-down', 'mixed'])
	}),
	z.strictObject({
		...common,
		category: z.literal('progression'),
		playback: z.enum(['block'])
	})
]);

export type ConfigParseResult =
	{ success: true; config: ExerciseConfig } | { success: false; problems: string[] };

/** Parses untrusted input into a valid, supported configuration. */
export function parseExerciseConfig(input: unknown): ConfigParseResult {
	const parsed = exerciseConfigSchema.safeParse(input);
	if (!parsed.success) {
		return {
			success: false,
			problems: parsed.error.issues.map((issue) =>
				issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message
			)
		};
	}
	const config = parsed.data;
	const problems = validateExerciseConfig(config);
	return problems.length > 0 ? { success: false, problems } : { success: true, config };
}
