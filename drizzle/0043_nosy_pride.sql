CREATE TABLE `rank_check_spends` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`project_id` text NOT NULL,
	`config_id` text NOT NULL,
	`domain` text NOT NULL,
	`keyword_count` integer NOT NULL,
	`devices` text DEFAULT 'desktop' NOT NULL,
	`serp_depth` integer NOT NULL,
	`method` text DEFAULT 'live' NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`cost_credits` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rank_check_spends_run_idx` ON `rank_check_spends` (`run_id`);--> statement-breakpoint
CREATE INDEX `rank_check_spends_project_created_idx` ON `rank_check_spends` (`project_id`,`created_at`);