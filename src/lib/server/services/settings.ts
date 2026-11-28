/**
 * Settings persistence (roadmap §8.4, AG-023). The timezone belongs to the profile
 * (`users.timezone`); other preferences are validated JSON values in `user_settings`.
 *
 * Settings never touch stored sessions: a session keeps the configuration it was created with.
 */

import { eq } from 'drizzle-orm';
import {
	DEFAULT_PREFERENCES,
	PREFERENCE_KEYS,
	preferenceSchemas,
	settingsUpdateSchema,
	type Preferences,
	type Settings
} from '#lib/contracts/settings.js';
import { isValidTimezone } from '#lib/core/time/zoned.js';
import type { AppDatabase } from '../db/connection.js';
import { userSettings, users } from '../db/schema.js';
import { log } from '../log.js';
import { notFound, ServiceError } from './errors.js';

export function createSettingsService({
	db,
	now = () => Date.now()
}: {
	db: AppDatabase;
	now?: () => number;
}) {
	function getSettings(userId: string): Settings {
		return db.transaction((tx) => {
			const user = tx
				.select({ timezone: users.timezone })
				.from(users)
				.where(eq(users.id, userId))
				.get();
			if (!user) throw notFound('Profile');
			const preferences: Preferences = { ...DEFAULT_PREFERENCES };
			const rows = tx.select().from(userSettings).where(eq(userSettings.userId, userId)).all();
			for (const row of rows) {
				if (!(PREFERENCE_KEYS as string[]).includes(row.key)) continue;
				const key = row.key as keyof Preferences;
				let value: unknown;
				try {
					value = JSON.parse(row.valueJson);
				} catch {
					value = undefined;
				}
				const parsed = preferenceSchemas[key].safeParse(value);
				if (parsed.success) {
					(preferences as Record<string, unknown>)[key] = parsed.data;
				} else {
					log('warn', 'Ignoring an invalid stored preference; using the default', { key });
				}
			}
			const timezone = isValidTimezone(user.timezone) ? user.timezone : 'UTC';
			return { ...preferences, timezone };
		});
	}

	/** Validates and saves every setting atomically. Throws `invalid_request` with field problems. */
	function updateSettings(userId: string, input: unknown): Settings {
		const parsed = settingsUpdateSchema.safeParse(input);
		if (!parsed.success) {
			const fields: Record<string, string> = {};
			for (const issue of parsed.error.issues) {
				const key = String(issue.path[0] ?? 'form');
				fields[key] ??= issue.message;
			}
			throw new ServiceError('invalid_request', 'Some settings are invalid', { fields });
		}
		const { timezone, ...preferences } = parsed.data;
		const at = now();
		db.transaction(
			(tx) => {
				const updated = tx
					.update(users)
					.set({ timezone, updatedAt: at })
					.where(eq(users.id, userId))
					.run();
				if (updated.changes === 0) throw notFound('Profile');
				for (const key of PREFERENCE_KEYS) {
					const valueJson = JSON.stringify(preferences[key]);
					tx.insert(userSettings)
						.values({ userId, key, valueJson, updatedAt: at })
						.onConflictDoUpdate({
							target: [userSettings.userId, userSettings.key],
							set: { valueJson, updatedAt: at }
						})
						.run();
				}
			},
			{ behavior: 'immediate' }
		);
		return getSettings(userId);
	}

	return { getSettings, updateSettings };
}

export type SettingsService = ReturnType<typeof createSettingsService>;
