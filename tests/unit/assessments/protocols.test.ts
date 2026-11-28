/**
 * Assessment protocols (AG-033) and the weekly-result rule (AG-035).
 */

import { describe, expect, it } from 'vitest';
import {
	ASSESSMENT_PROTOCOLS,
	buildBlueprint,
	chanceLevel,
	getProtocol,
	itemConfig,
	nextItem,
	remainingItems,
	weeklyResults,
	type AssessmentRun,
	type BlueprintItem
} from '#lib/core/assessments/protocols.js';
import { PLAYABLE_MAX_MIDI, PLAYABLE_MIN_MIDI } from '#lib/core/exercises/common.js';
import { generateQuestion, validateExerciseConfig } from '#lib/core/exercises/registry.js';
import { seededRng } from '#lib/core/random.js';

const EXPECTED = {
	'interval-foundation-v1': { items: 20, perTarget: 4, targets: ['m3', 'M3', 'P4', 'P5', 'P8'] },
	'scale-foundation-v1': {
		items: 24,
		perTarget: 6,
		targets: ['major', 'natural-minor', 'harmonic-minor', 'melodic-minor']
	},
	'chord-foundation-v1': {
		items: 32,
		perTarget: 4,
		targets: ['maj', 'min', 'dim', 'aug', 'maj7', 'min7', 'dom7', 'half-dim7']
	}
} as const;

const count = (items: readonly BlueprintItem[]) => {
	const counts: Record<string, number> = {};
	for (const item of items) counts[item.target] = (counts[item.target] ?? 0) + 1;
	return counts;
};

describe('protocols (AG-033)', () => {
	it('are the three roadmap protocols with exact target counts', () => {
		expect(ASSESSMENT_PROTOCOLS.map((p) => p.id)).toEqual(Object.keys(EXPECTED));
		for (const protocol of ASSESSMENT_PROTOCOLS) {
			const expected = EXPECTED[protocol.id as keyof typeof EXPECTED];
			expect(protocol.blueprint).toHaveLength(expected.items);
			expect(protocol.config.questionCount).toBe(expected.items);
			expect(count(protocol.blueprint)).toEqual(
				Object.fromEntries(expected.targets.map((t) => [t, expected.perTarget]))
			);
			expect([...protocol.config.answerPool].sort()).toEqual([...expected.targets].sort());
			expect(protocol.config).toMatchObject({
				mode: 'assessment',
				instrument: 'synth',
				tempoBpm: 100,
				rootMode: 'random'
			});
			expect(chanceLevel(protocol)).toBe(1 / expected.targets.length);
		}
	});

	it('use fixed playback: ascending intervals and scales, harmonic root-position chords', () => {
		expect(getProtocol('interval-foundation-v1')!.config.playback).toBe('ascending');
		expect(getProtocol('scale-foundation-v1')!.config.playback).toBe('ascending');
		expect(getProtocol('chord-foundation-v1')!.config.playback).toBe('harmonic');
	});

	it('are valid configurations only where assessments are allowed', () => {
		for (const protocol of ASSESSMENT_PROTOCOLS) {
			expect(validateExerciseConfig(protocol.config, { allowAssessment: true })).toEqual([]);
			// A client cannot create an assessment through the practice endpoint.
			expect(validateExerciseConfig(protocol.config)).toContain(
				'mode "assessment" is not available here'
			);
		}
	});

	it('generate every blueprint item at its root, inside the playable range', () => {
		for (const protocol of ASSESSMENT_PROTOCOLS) {
			for (const item of protocol.blueprint) {
				expect(item.rootMidi).toBeGreaterThanOrEqual(protocol.config.rootMinMidi);
				expect(item.rootMidi).toBeLessThanOrEqual(protocol.config.rootMaxMidi);
				const question = generateQuestion(itemConfig(protocol, item), {
					target: item.target,
					rng: seededRng(1)
				});
				expect(question.target).toBe(item.target);
				expect(question.rootMidi).toBe(item.rootMidi);
				expect(question.actualPlayback).toBe(protocol.config.playback);
				expect(question.options.map((o) => o.id)).toEqual(protocol.config.answerPool);
				for (const event of question.audio.events) {
					for (const midi of event.midiNotes) {
						expect(midi).toBeGreaterThanOrEqual(PLAYABLE_MIN_MIDI);
						expect(midi).toBeLessThanOrEqual(PLAYABLE_MAX_MIDI);
					}
				}
			}
		}
	});

	it('spread each target over the register and the whole run over every root', () => {
		for (const protocol of ASSESSMENT_PROTOCOLS) {
			const span = protocol.config.rootMaxMidi - protocol.config.rootMinMidi + 1;
			for (const target of protocol.config.answerPool) {
				const roots = protocol.blueprint.filter((i) => i.target === target).map((i) => i.rootMidi);
				expect(new Set(roots).size).toBe(roots.length); // never the same root twice
				expect(Math.max(...roots) - Math.min(...roots)).toBeGreaterThanOrEqual(span / 2);
			}
			const used = new Set(protocol.blueprint.map((i) => i.rootMidi));
			expect(used.size).toBeGreaterThanOrEqual(Math.min(span, protocol.blueprint.length) - 2);
		}
		expect(buildBlueprint(['a', 'b'], 3, 48, 59)).toEqual([
			{ target: 'a', rootMidi: 48 },
			{ target: 'a', rootMidi: 52 },
			{ target: 'a', rootMidi: 56 },
			{ target: 'b', rootMidi: 50 },
			{ target: 'b', rootMidi: 54 },
			{ target: 'b', rootMidi: 58 }
		]);
	});

	it('ask each blueprint item exactly once, in a different order per seed', () => {
		const protocol = getProtocol('chord-foundation-v1')!;
		const run = (seed: number) => {
			const rng = seededRng(seed);
			const asked: BlueprintItem[] = [];
			for (
				let item = nextItem(protocol.blueprint, asked, rng);
				item;
				item = nextItem(protocol.blueprint, asked, rng)
			) {
				asked.push(item);
			}
			return asked;
		};
		const first = run(1);
		const second = run(2);
		const sortKey = (items: BlueprintItem[]) =>
			items.map((i) => `${i.target}@${i.rootMidi}`).sort();
		expect(first).toHaveLength(32);
		expect(sortKey(first)).toEqual(sortKey(protocol.blueprint));
		expect(sortKey(second)).toEqual(sortKey(protocol.blueprint));
		expect(first).not.toEqual(second);
		expect(remainingItems(protocol.blueprint, first)).toEqual([]);
	});
});

describe('weekly results (AG-035)', () => {
	const run = (
		sessionId: string,
		iso: string,
		correct: number,
		protocolId = 'interval-foundation-v1'
	): AssessmentRun => ({
		sessionId,
		protocolId,
		endedAt: Date.parse(iso),
		attempts: 20,
		correct,
		medianResponseMs: 1500,
		responseSamples: 20
	});

	it('takes the first completed run of each local Monday-first week and lists the others', () => {
		const results = weeklyResults(
			[
				run('b', '2026-11-25T10:00:00Z', 18), // Wednesday, second run of that week
				run('a', '2026-11-23T10:00:00Z', 12), // Monday, first run of that week
				run('c', '2026-11-29T22:30:00Z', 15), // Sunday 23:30 in Rome: same week
				run('d', '2026-11-29T23:30:00Z', 16) // Monday 00:30 in Rome: next week
			],
			'Europe/Rome'
		);
		expect(
			results.map((r) => [r.week, r.run.sessionId, r.otherRuns.map((o) => o.sessionId)])
		).toEqual([
			['2026-11-23', 'a', ['b', 'c']],
			['2026-11-30', 'd', []]
		]);
		// The weekly result is not the best score of the week.
		expect(results[0].accuracy).toBe(12 / 20);
		expect(weeklyResults([], 'UTC')).toEqual([]);
	});

	it('never mixes protocols or versions', () => {
		expect(() =>
			weeklyResults(
				[
					run('a', '2026-11-23T10:00:00Z', 10),
					run('b', '2026-11-24T10:00:00Z', 10, 'interval-foundation-v2')
				],
				'UTC'
			)
		).toThrow(RangeError);
	});
});
