/**
 * User preferences (roadmap §8.4, AG-023). Validated on the server when saved and when read, so
 * a stored value from an older version never breaks the application: invalid values fall back to
 * the default for that key.
 *
 * Preferences apply to new sessions only. Existing sessions keep their stored configuration.
 */

import { z } from 'zod';
import { isValidTimezone } from '#lib/core/time/zoned.js';

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Instruments a session can use. An optional sampled instrument is planned for M11 (AG-046). */
export const INSTRUMENTS = [{ id: 'synth', label: 'Synthesizer' }] as const;

export const preferenceSchemas = {
	theme: z.enum(THEMES),
	/** Questions in a new session; null = unlimited. */
	defaultQuestionCount: z.union([z.literal(10), z.literal(20), z.literal(50), z.null()]),
	instrument: z.enum(['synth']),
	/** Initial master volume, 0..1. */
	volume: z.number().min(0).max(1)
} as const;

export type PreferenceKey = keyof typeof preferenceSchemas;
export const PREFERENCE_KEYS = Object.keys(preferenceSchemas) as PreferenceKey[];

export type Preferences = { [K in PreferenceKey]: z.infer<(typeof preferenceSchemas)[K]> };

export const DEFAULT_PREFERENCES: Preferences = {
	theme: 'system',
	defaultQuestionCount: 20,
	instrument: 'synth',
	/** Same as the audio engine's DEFAULT_VOLUME (checked by a unit test). */
	volume: 0.6
};

export interface Settings extends Preferences {
	/** IANA timezone of the profile: defines local dates for history and activity. */
	timezone: string;
}

export const timezoneSchema = z
	.string()
	.trim()
	.min(1, 'Choose a timezone')
	.max(64)
	.refine(isValidTimezone, 'Unknown timezone');

/** A complete settings update (the settings form always submits every field). */
export const settingsUpdateSchema = z.strictObject({
	timezone: timezoneSchema,
	theme: preferenceSchemas.theme,
	defaultQuestionCount: preferenceSchemas.defaultQuestionCount,
	instrument: preferenceSchemas.instrument,
	volume: preferenceSchemas.volume
});
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;

/** Converts submitted form fields (all strings) into a settings update candidate. */
export function settingsFromForm(form: FormData): Record<string, unknown> {
	const text = (key: string) => {
		const value = form.get(key);
		return typeof value === 'string' ? value : undefined;
	};
	const length = text('defaultQuestionCount');
	const volume = text('volume');
	return {
		timezone: text('timezone'),
		theme: text('theme'),
		instrument: text('instrument'),
		defaultQuestionCount:
			length === 'unlimited' ? null : length === undefined ? undefined : Number(length),
		volume: volume === undefined || volume.trim() === '' ? undefined : Number(volume)
	};
}
