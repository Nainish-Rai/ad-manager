CREATE TABLE `recheck_items` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`rule_pack_id` text NOT NULL,
	`ad_id` text NOT NULL,
	`ad_version_id` text NOT NULL,
	`outcome` text DEFAULT 'pending' NOT NULL,
	`new_findings` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `recheck_runs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rule_pack_id`) REFERENCES `rule_packs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`ad_id`) REFERENCES `ads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`ad_version_id`) REFERENCES `ad_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recheck_items_version_pack` ON `recheck_items` (`ad_version_id`,`rule_pack_id`);--> statement-breakpoint
CREATE TABLE `recheck_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`rule_pack_id` text NOT NULL,
	`trigger` text NOT NULL,
	`rule_change_id` text,
	`changed_rule_codes` text DEFAULT '[]' NOT NULL,
	`state` text DEFAULT 'running' NOT NULL,
	`started_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`rule_pack_id`) REFERENCES `rule_packs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`rule_change_id`) REFERENCES `rule_changes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recheck_runs_rule_pack_id_unique` ON `recheck_runs` (`rule_pack_id`);--> statement-breakpoint
CREATE TABLE `rule_change_drafts` (
	`id` text PRIMARY KEY NOT NULL,
	`regulatory_update_id` text NOT NULL,
	`state` text NOT NULL,
	`failure` text,
	`drafted` integer DEFAULT 0 NOT NULL,
	`requested_by_id` text,
	`started_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`finished_at` integer,
	FOREIGN KEY (`regulatory_update_id`) REFERENCES `regulatory_updates`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`requested_by_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `rule_change_drafts_regulatory_update_id_unique` ON `rule_change_drafts` (`regulatory_update_id`);--> statement-breakpoint
ALTER TABLE `rule_changes` ADD `decision_reason` text;