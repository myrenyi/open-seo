CREATE TABLE `indexnow_push_history` (
	`id` text PRIMARY KEY NOT NULL,
	`site_id` text NOT NULL,
	`pushed_at` text NOT NULL,
	`mode` text NOT NULL,
	`url_count` integer DEFAULT 0 NOT NULL,
	`success` integer DEFAULT false NOT NULL,
	`http_code` integer,
	`message` text,
	FOREIGN KEY (`site_id`) REFERENCES `indexnow_sites`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `indexnow_push_history_site_pushed_idx` ON `indexnow_push_history` (`site_id`,`pushed_at`);--> statement-breakpoint
CREATE TABLE `indexnow_sites` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`host` text NOT NULL,
	`key` text,
	`sitemap_url` text,
	`schedule_interval` text DEFAULT 'manual' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`last_pushed_at` text,
	`last_push_url_count` integer,
	`last_push_success` integer,
	`last_push_message` text,
	`created_at` text DEFAULT (current_timestamp) NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `indexnow_sites_project_host_idx` ON `indexnow_sites` (`project_id`,`host`);--> statement-breakpoint
CREATE INDEX `indexnow_sites_active_idx` ON `indexnow_sites` (`is_active`);--> statement-breakpoint
CREATE TABLE `indexnow_url_state` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`site_id` text NOT NULL,
	`url` text NOT NULL,
	`lastmod_hash` text,
	`last_pushed_at` text,
	`push_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`site_id`) REFERENCES `indexnow_sites`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `indexnow_url_state_site_url_idx` ON `indexnow_url_state` (`site_id`,`url`);--> statement-breakpoint
CREATE INDEX `indexnow_url_state_site_idx` ON `indexnow_url_state` (`site_id`);