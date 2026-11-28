CREATE TABLE `session_activity` (
	`session_id` text NOT NULL,
	`segment_id` text NOT NULL,
	`active_ms` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`session_id`, `segment_id`),
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "session_activity_ms" CHECK("session_activity"."active_ms" >= 0)
);
