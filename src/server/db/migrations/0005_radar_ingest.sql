CREATE TABLE `regulatory_feed_validators` (
	`url` text PRIMARY KEY NOT NULL,
	`etag` text,
	`last_modified` text,
	`checked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `regulatory_ingest_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`trigger` text NOT NULL,
	`state` text DEFAULT 'running' NOT NULL,
	`feeds` text DEFAULT '[]' NOT NULL,
	`summarized` integer DEFAULT 0 NOT NULL,
	`summary_failures` integer DEFAULT 0 NOT NULL,
	`clustered` integer DEFAULT 0 NOT NULL,
	`requested_by_id` text,
	`started_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`requested_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `regulatory_updates` ADD `key_phrases` text;--> statement-breakpoint
ALTER TABLE `regulatory_updates` ADD `subjects` text;--> statement-breakpoint
ALTER TABLE `regulatory_updates` ADD `cluster_of_id` text;