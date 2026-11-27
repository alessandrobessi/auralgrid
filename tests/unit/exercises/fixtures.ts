import { configFromPreset, getPreset } from '#lib/core/exercises/presets.js';

/** A valid configuration from a preset, with optional overrides. */
export function presetConfig(presetId: string, overrides: Record<string, unknown> = {}) {
	const preset = getPreset(presetId);
	if (!preset) throw new Error(`Unknown preset ${presetId}`);
	return { ...configFromPreset(preset), ...overrides };
}
