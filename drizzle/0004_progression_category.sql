PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_assessment_protocols` (
	`id` text PRIMARY KEY NOT NULL,
	`category` text NOT NULL,
	`version` integer NOT NULL,
	`config_json` text NOT NULL,
	`blueprint_json` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "protocol_category" CHECK("__new_assessment_protocols"."category" in ('interval', 'scale', 'chord', 'progression'))
);
--> statement-breakpoint
INSERT INTO `__new_assessment_protocols`("id", "category", "version", "config_json", "blueprint_json", "created_at") SELECT "id", "category", "version", "config_json", "blueprint_json", "created_at" FROM `assessment_protocols`;--> statement-breakpoint
DROP TABLE `assessment_protocols`;--> statement-breakpoint
ALTER TABLE `__new_assessment_protocols` RENAME TO `assessment_protocols`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_exercise_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`category` text NOT NULL,
	`name` text NOT NULL,
	`current_version` text NOT NULL,
	`active` integer NOT NULL,
	CONSTRAINT "exercise_category" CHECK("__new_exercise_definitions"."category" in ('interval', 'scale', 'chord', 'progression'))
);
--> statement-breakpoint
INSERT INTO `__new_exercise_definitions`("id", "category", "name", "current_version", "active") SELECT "id", "category", "name", "current_version", "active" FROM `exercise_definitions`;--> statement-breakpoint
DROP TABLE `exercise_definitions`;--> statement-breakpoint
ALTER TABLE `__new_exercise_definitions` RENAME TO `exercise_definitions`;