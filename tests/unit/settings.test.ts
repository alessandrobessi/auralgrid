import { describe, expect, it } from 'vitest';
import { DEFAULT_VOLUME } from '#lib/audio/types.js';
import {
	DEFAULT_PREFERENCES,
	settingsFromForm,
	settingsUpdateSchema
} from '#lib/contracts/settings.js';

function form(values: Record<string, string>) {
	const data = new FormData();
	for (const [key, value] of Object.entries(values)) data.set(key, value);
	return data;
}

describe('settings contract (AG-023)', () => {
	it('uses the audio engine default volume', () => {
		expect(DEFAULT_PREFERENCES.volume).toBe(DEFAULT_VOLUME);
	});

	it('parses a complete form, including an unlimited session length', () => {
		const values = settingsFromForm(
			form({
				timezone: ' America/New_York ',
				theme: 'dark',
				defaultQuestionCount: 'unlimited',
				instrument: 'synth',
				volume: '0.35'
			})
		);
		expect(settingsUpdateSchema.parse(values)).toEqual({
			timezone: 'America/New_York',
			theme: 'dark',
			defaultQuestionCount: null,
			instrument: 'synth',
			volume: 0.35
		});
	});

	it('rejects unknown timezones, themes, lengths, instruments, and volumes', () => {
		const base = {
			timezone: 'Europe/Rome',
			theme: 'light',
			defaultQuestionCount: '10',
			instrument: 'synth',
			volume: '0.5'
		};
		for (const [key, value] of [
			['timezone', 'Mars/Olympus'],
			['timezone', ''],
			['theme', 'blue'],
			['defaultQuestionCount', '15'],
			['instrument', 'piano'],
			['volume', '2'],
			['volume', 'loud']
		]) {
			const result = settingsUpdateSchema.safeParse(
				settingsFromForm(form({ ...base, [key]: value }))
			);
			expect(result.success, `${key}=${value}`).toBe(false);
		}
		expect(settingsUpdateSchema.safeParse(settingsFromForm(form(base))).success).toBe(true);
	});
});
