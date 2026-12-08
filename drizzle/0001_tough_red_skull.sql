CREATE TABLE `vps2_legacy` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`snapshot` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `vps2_migration_parts` (
	`id` text PRIMARY KEY NOT NULL,
	`sha256` text NOT NULL,
	`created` text NOT NULL
);
