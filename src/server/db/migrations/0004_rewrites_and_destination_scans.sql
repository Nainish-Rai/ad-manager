CREATE TABLE `rewrites` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`finding_id` text NOT NULL,
	`ad_version_id` text NOT NULL,
	`field` text NOT NULL,
	`span_start` integer NOT NULL,
	`span_end` integer NOT NULL,
	`original_text` text NOT NULL,
	`text` text NOT NULL,
	`state` text DEFAULT 'suggested' NOT NULL,
	`applied_ad_version_id` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`finding_id`) REFERENCES `findings`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`ad_version_id`) REFERENCES `ad_versions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`applied_ad_version_id`) REFERENCES `ad_versions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `destination_scans` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`ad_version_id` text NOT NULL,
	`scan` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`ad_version_id`) REFERENCES `ad_versions`(`id`) ON UPDATE no action ON DELETE no action
);
