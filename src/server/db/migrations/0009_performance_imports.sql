CREATE TABLE `ad_performance` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`import_id` text NOT NULL,
	`ad_id` text NOT NULL,
	`impressions` integer NOT NULL,
	`clicks` integer NOT NULL,
	`spend_cents` integer NOT NULL,
	`conversions` real NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`import_id`) REFERENCES `performance_imports`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`ad_id`) REFERENCES `ads`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ad_performance_import_ad` ON `ad_performance` (`import_id`,`ad_id`);--> statement-breakpoint
CREATE TABLE `performance_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`platform` text NOT NULL,
	`file_name` text NOT NULL,
	`row_count` integer NOT NULL,
	`matched_row_count` integer NOT NULL,
	`matched_ad_count` integer NOT NULL,
	`total_row_count` integer NOT NULL,
	`unmatched_rows` text NOT NULL,
	`period_from` text,
	`period_to` text,
	`created_by_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
