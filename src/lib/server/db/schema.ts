/**
 * Database schema (roadmap §6.2). Timestamps are UTC Unix milliseconds. IDs are UUID text.
 * JSON columns hold validated, serialized snapshots that are never rewritten.
 *
 * This file is read by drizzle-kit to generate migrations in `drizzle/`; keep it free of
 * application imports.
 */

import { sql } from 'drizzle-orm';
import {
	check,
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
	id: text('id').primaryKey(),
	displayName: text('display_name').notNull(),
	timezone: text('timezone').notNull(),
	createdAt: integer('created_at').notNull(),
	updatedAt: integer('updated_at').notNull()
});

export const exerciseDefinitions = sqliteTable(
	'exercise_definitions',
	{
		id: text('id').primaryKey(),
		category: text('category').notNull(),
		name: text('name').notNull(),
		currentVersion: text('current_version').notNull(),
		active: integer('active', { mode: 'boolean' }).notNull()
	},
	(t) => [
		check('exercise_category', sql`${t.category} in ('interval', 'scale', 'chord', 'progression')`)
	]
);

/**
 * Assessment protocols (roadmap §9.3, ADR 0012). Rows are immutable: startup inserts missing
 * protocols and refuses to start if a stored protocol differs from the code with the same ID.
 */
export const assessmentProtocols = sqliteTable(
	'assessment_protocols',
	{
		id: text('id').primaryKey(),
		category: text('category').notNull(),
		version: integer('version').notNull(),
		configJson: text('config_json').notNull(),
		blueprintJson: text('blueprint_json').notNull(),
		createdAt: integer('created_at').notNull()
	},
	(t) => [
		check('protocol_category', sql`${t.category} in ('interval', 'scale', 'chord', 'progression')`)
	]
);

export const sessions = sqliteTable(
	'sessions',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => users.id),
		exerciseId: text('exercise_id')
			.notNull()
			.references(() => exerciseDefinitions.id),
		exerciseVersion: text('exercise_version').notNull(),
		mode: text('mode').notNull(),
		configJson: text('config_json').notNull(),
		status: text('status').notNull(),
		startedAt: integer('started_at').notNull(),
		endedAt: integer('ended_at'),
		activeDurationMs: integer('active_duration_ms'),
		/** The protocol of an assessment session; null for practice. */
		assessmentProtocolId: text('assessment_protocol_id').references(() => assessmentProtocols.id),
		/** Client idempotency key for session creation; unique per user. */
		creationRequestId: text('creation_request_id').notNull()
	},
	(t) => [
		check('session_mode', sql`${t.mode} in ('practice', 'assessment', 'adaptive')`),
		check('session_status', sql`${t.status} in ('active', 'completed', 'incomplete', 'abandoned')`),
		check(
			'session_ended',
			sql`(${t.status} = 'active' and ${t.endedAt} is null) or (${t.status} <> 'active' and ${t.endedAt} is not null)`
		),
		uniqueIndex('sessions_user_creation_request_unique').on(t.userId, t.creationRequestId),
		index('sessions_user_started_idx').on(t.userId, t.startedAt),
		index('sessions_user_exercise_started_idx').on(t.userId, t.exerciseId, t.startedAt)
	]
);

export const questions = sqliteTable(
	'questions',
	{
		id: text('id').primaryKey(),
		sessionId: text('session_id')
			.notNull()
			.references(() => sessions.id),
		sequence: integer('sequence').notNull(),
		targetId: text('target_id').notNull(),
		rootMidi: integer('root_midi').notNull(),
		actualPlayback: text('actual_playback').notNull(),
		audioJson: text('audio_json').notNull(),
		optionsJson: text('options_json').notNull(),
		generatorVersion: text('generator_version').notNull(),
		catalogVersion: text('catalog_version').notNull(),
		issuedAt: integer('issued_at').notNull(),
		/** Why an adaptive scheduler chose this target (JSON); null for practice and assessments. */
		selectionJson: text('selection_json')
	},
	(t) => [
		check('question_sequence', sql`${t.sequence} >= 1`),
		check('question_root', sql`${t.rootMidi} between 0 and 127`),
		uniqueIndex('questions_session_sequence_unique').on(t.sessionId, t.sequence)
	]
);

export const attempts = sqliteTable(
	'attempts',
	{
		id: text('id').primaryKey(),
		questionId: text('question_id')
			.notNull()
			.references(() => questions.id),
		selectedAnswerId: text('selected_answer_id').notNull(),
		isCorrect: integer('is_correct', { mode: 'boolean' }).notNull(),
		responseTimeMs: integer('response_time_ms'),
		replayCount: integer('replay_count').notNull(),
		answeredAt: integer('answered_at').notNull()
	},
	(t) => [
		check('attempt_replays', sql`${t.replayCount} >= 0`),
		check('attempt_response_time', sql`${t.responseTimeMs} is null or ${t.responseTimeMs} >= 0`),
		uniqueIndex('attempts_question_unique').on(t.questionId),
		index('attempts_answered_idx').on(t.answeredAt)
	]
);

export const userSettings = sqliteTable(
	'user_settings',
	{
		userId: text('user_id')
			.notNull()
			.references(() => users.id),
		key: text('key').notNull(),
		valueJson: text('value_json').notNull(),
		updatedAt: integer('updated_at').notNull()
	},
	(t) => [primaryKey({ columns: [t.userId, t.key] })]
);

/**
 * Active-duration checkpoints (AG-021, ADR 0009). Each visit to a session page reports the
 * cumulative active time of its own segment; reports are idempotent (the maximum is kept).
 * `sessions.active_duration_ms` caches the sum and can be rebuilt from this table.
 */
export const sessionActivity = sqliteTable(
	'session_activity',
	{
		sessionId: text('session_id')
			.notNull()
			.references(() => sessions.id),
		segmentId: text('segment_id').notNull(),
		activeMs: integer('active_ms').notNull(),
		updatedAt: integer('updated_at').notNull()
	},
	(t) => [
		primaryKey({ columns: [t.sessionId, t.segmentId] }),
		check('session_activity_ms', sql`${t.activeMs} >= 0`)
	]
);
