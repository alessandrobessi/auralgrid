import { describe, expect, it } from 'vitest';
import { describeConfig, presetName } from '#lib/core/exercises/describe.js';
import { presetConfig } from './fixtures.js';

describe('describeConfig', () => {
	it('describes a preset configuration with labels from the catalog', () => {
		const config = presetConfig('basic-intervals');
		const lines = Object.fromEntries(describeConfig(config).map((l) => [l.label, l.value]));
		expect(lines).toMatchObject({
			Preset: 'Basic intervals (1)',
			Playback: 'Ascending',
			Tempo: '100 BPM',
			Length: '20 questions',
			Instrument: 'Synthesizer',
			Mode: 'Practice'
		});
		expect(lines.Answers).toContain('Minor third');
		expect(lines['Starting note']).toMatch(/^Random, C3–B4$/);
	});

	it('describes custom, fixed-root, unlimited configurations and unknown IDs', () => {
		const config = {
			...presetConfig('triads'),
			presetId: undefined,
			rootMode: 'fixed' as const,
			fixedRootMidi: 60,
			questionCount: null,
			answerPool: ['maj', 'retired-id']
		};
		const lines = Object.fromEntries(describeConfig(config).map((l) => [l.label, l.value]));
		expect(lines).toMatchObject({
			Preset: 'Custom',
			'Starting note': 'Fixed: C4',
			Length: 'Unlimited',
			Answers: 'Major, retired-id'
		});
		expect(presetName({ presetId: 'gone@3' })).toBe('gone');
	});
});
