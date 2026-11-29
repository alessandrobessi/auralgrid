import { describe, expect, it } from 'vitest';
import { PRESETS, configFromPreset } from '#lib/core/exercises/presets.js';
import {
	generateQuestion,
	getExercise,
	listExercises,
	validateExerciseConfig
} from '#lib/core/exercises/registry.js';
import { selectBalancedTarget } from '#lib/core/exercises/scheduler.js';
import { seededRng } from '#lib/core/random.js';
import { CATALOG_VERSION } from '#lib/core/music/catalog.js';
import { validatePattern } from '#lib/core/music/patterns.js';

describe('presets', () => {
	it('cover every roadmap preset with unique IDs', () => {
		expect(PRESETS.map((p) => p.id)).toEqual([
			'basic-intervals',
			'all-simple-intervals',
			'major-vs-minor-scales',
			'minor-scale-family',
			'pentatonic-and-blues',
			'modes',
			'major-vs-minor-chords',
			'triads',
			'seventh-chords',
			'major-progressions',
			'pop-progressions',
			'minor-progressions'
		]);
	});

	it.each(PRESETS.map((p) => [p.id, p] as const))(
		'%s is a valid configuration with at least two options',
		(_id, preset) => {
			const config = configFromPreset(preset);
			expect(validateExerciseConfig(config)).toEqual([]);
			expect(new Set(config.answerPool).size).toBeGreaterThanOrEqual(2);
			expect(config.presetId).toBe(`${preset.id}@${preset.version}`);
			expect(config.questionCount).toBe(20);
			expect(config.tempoBpm).toBe(100);
		}
	);

	it.each(PRESETS.map((p) => [p.id, p] as const))(
		'%s generates balanced questions whose target is always an option',
		(_id, preset) => {
			const config = configFromPreset(preset);
			const rng = seededRng(99);
			const issued: string[] = [];
			const blocks = 3;
			for (let i = 0; i < config.answerPool.length * blocks; i++) {
				const target = selectBalancedTarget(config.answerPool, issued, rng);
				issued.push(target);
				const q = generateQuestion(config, { target, rng });
				expect(q.target).toBe(target);
				// Options always follow the catalog order (predictable number shortcuts).
				const catalogOrder = getExercise(config.exerciseId)!
					.structures.map((s) => s.id)
					.filter((id) => config.answerPool.includes(id));
				expect(q.options.map((o) => o.id)).toEqual(catalogOrder);
				expect(validatePattern(q.audio)).toEqual([]);
				expect(q.prompt).toBe(getExercise(config.exerciseId)?.prompt);
			}
			for (const target of config.answerPool) {
				expect(issued.filter((t) => t === target)).toHaveLength(blocks);
			}
		}
	);
});

describe('generator version snapshots', () => {
	/**
	 * If a snapshot changes, the generator's output changed for identical input: bump the
	 * exercise `version` (or `CATALOG_VERSION`) so historical questions stay interpretable.
	 */
	it.each(listExercises().map((e) => [e.id, e] as const))(
		'%s output is pinned to its version',
		(_id, exercise) => {
			const preset = PRESETS.find((p) => p.exerciseId === exercise.id)!;
			const config = configFromPreset(preset);
			const question = exercise.generate(config, {
				target: config.answerPool[1],
				rng: seededRng(2026)
			});
			expect({
				version: exercise.version,
				catalogVersion: CATALOG_VERSION,
				question
			}).toMatchSnapshot();
		}
	);
});
