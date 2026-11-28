/**
 * Application-wide server state: one database connection per process (ADR 0002).
 *
 * `initializeApp` runs from the `init` server hook: it opens the database at DATABASE_PATH,
 * applies migrations, and seeds the local profile and exercise definitions. Any failure stops
 * the server with a clear message; the database is never reset.
 */

import { DATABASE_PATH, DEFAULT_TIMEZONE } from '$app/env/private';
import { ASSESSMENT_PROTOCOLS } from '#lib/core/assessments/protocols.js';
import { listExercises } from '#lib/core/exercises/registry.js';
import {
	ensureLocalProfile,
	isValidTimezone,
	migrateDatabase,
	openDatabase,
	syncAssessmentProtocols,
	syncExerciseDefinitions,
	type DatabaseHandle
} from './db/connection.js';
import { log } from './log.js';
import { createActivityService, type ActivityService } from './services/activity.js';
import { createStatisticsService, type StatisticsService } from './services/statistics.js';
import { createAssessmentService, type AssessmentService } from './services/assessments.js';
import { createExportService, type ExportService } from './services/export.js';
import { createProgressService, type ProgressService } from './services/progress.js';
import {
	createRecommendationService,
	type RecommendationService
} from './services/recommendations.js';
import { createHistoryService, type HistoryService } from './services/history.js';
import { createSettingsService, type SettingsService } from './services/settings.js';
import { createTrainingService, type TrainingService } from './services/training.js';

interface AppState {
	database: DatabaseHandle;
	userId: string;
	training: TrainingService;
	history: HistoryService;
	settings: SettingsService;
	activity: ActivityService;
	statistics: StatisticsService;
	assessments: AssessmentService;
	exports: ExportService;
	recommendations: RecommendationService;
	progress: ProgressService;
}

let state: AppState | undefined;

function resolveTimezone(): string {
	const candidates = [DEFAULT_TIMEZONE, Intl.DateTimeFormat().resolvedOptions().timeZone, 'UTC'];
	return candidates.find((tz): tz is string => Boolean(tz) && isValidTimezone(tz!))!;
}

export function initializeApp(): AppState {
	if (state) return state;
	let database: DatabaseHandle | undefined;
	try {
		database = openDatabase(DATABASE_PATH);
		migrateDatabase(database.db);
		syncExerciseDefinitions(
			database.db,
			listExercises().map((e) => ({
				id: e.id,
				category: e.category,
				name: e.name,
				version: e.version
			}))
		);
		syncAssessmentProtocols(database.db, ASSESSMENT_PROTOCOLS, Date.now());
		const userId = ensureLocalProfile(database.db, {
			timezone: resolveTimezone(),
			now: Date.now()
		});
		const { db } = database;
		const assessments = createAssessmentService({ db });
		state = {
			database,
			userId,
			training: createTrainingService({ db }),
			history: createHistoryService({ db }),
			settings: createSettingsService({ db }),
			activity: createActivityService({ db }),
			statistics: createStatisticsService({ db }),
			assessments,
			exports: createExportService({ db }),
			recommendations: createRecommendationService({ db }),
			progress: createProgressService({ db, assessments })
		};
		log('info', 'Database ready', { path: DATABASE_PATH });
		return state;
	} catch (error) {
		database?.close();
		throw new Error(
			`[auralgrid] Could not initialize the database at ${DATABASE_PATH}. ` +
				'The server will not start. The database file has not been deleted or reset.',
			{ cause: error }
		);
	}
}

export function app(): AppState {
	return state ?? initializeApp();
}
