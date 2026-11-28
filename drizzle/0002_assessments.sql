CREATE TABLE `assessment_protocols` (
	`id` text PRIMARY KEY NOT NULL,
	`category` text NOT NULL,
	`version` integer NOT NULL,
	`config_json` text NOT NULL,
	`blueprint_json` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "protocol_category" CHECK("assessment_protocols"."category" in ('interval', 'scale', 'chord'))
);
--> statement-breakpoint
ALTER TABLE `sessions` ADD `assessment_protocol_id` text REFERENCES assessment_protocols(id);