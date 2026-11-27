CREATE TABLE `attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`question_id` text NOT NULL,
	`selected_answer_id` text NOT NULL,
	`is_correct` integer NOT NULL,
	`response_time_ms` integer,
	`replay_count` integer NOT NULL,
	`answered_at` integer NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "attempt_replays" CHECK("attempts"."replay_count" >= 0),
	CONSTRAINT "attempt_response_time" CHECK("attempts"."response_time_ms" is null or "attempts"."response_time_ms" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attempts_question_unique` ON `attempts` (`question_id`);--> statement-breakpoint
CREATE INDEX `attempts_answered_idx` ON `attempts` (`answered_at`);--> statement-breakpoint
CREATE TABLE `exercise_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`category` text NOT NULL,
	`name` text NOT NULL,
	`current_version` text NOT NULL,
	`active` integer NOT NULL,
	CONSTRAINT "exercise_category" CHECK("exercise_definitions"."category" in ('interval', 'scale', 'chord'))
);
--> statement-breakpoint
CREATE TABLE `questions` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`target_id` text NOT NULL,
	`root_midi` integer NOT NULL,
	`actual_playback` text NOT NULL,
	`audio_json` text NOT NULL,
	`options_json` text NOT NULL,
	`generator_version` text NOT NULL,
	`catalog_version` text NOT NULL,
	`issued_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "question_sequence" CHECK("questions"."sequence" >= 1),
	CONSTRAINT "question_root" CHECK("questions"."root_midi" between 0 and 127)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `questions_session_sequence_unique` ON `questions` (`session_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`exercise_id` text NOT NULL,
	`exercise_version` text NOT NULL,
	`mode` text NOT NULL,
	`config_json` text NOT NULL,
	`status` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`active_duration_ms` integer,
	`creation_request_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`exercise_id`) REFERENCES `exercise_definitions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "session_mode" CHECK("sessions"."mode" in ('practice', 'assessment', 'adaptive')),
	CONSTRAINT "session_status" CHECK("sessions"."status" in ('active', 'completed', 'incomplete', 'abandoned')),
	CONSTRAINT "session_ended" CHECK(("sessions"."status" = 'active' and "sessions"."ended_at" is null) or ("sessions"."status" <> 'active' and "sessions"."ended_at" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_user_creation_request_unique` ON `sessions` (`user_id`,`creation_request_id`);--> statement-breakpoint
CREATE INDEX `sessions_user_started_idx` ON `sessions` (`user_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `sessions_user_exercise_started_idx` ON `sessions` (`user_id`,`exercise_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `user_settings` (
	`user_id` text NOT NULL,
	`key` text NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`timezone` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
