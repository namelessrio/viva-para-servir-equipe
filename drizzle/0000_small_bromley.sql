CREATE TABLE `vps2_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`profile` text NOT NULL,
	`action` text NOT NULL,
	`resource` text NOT NULL,
	`record_id` text NOT NULL,
	`before` text,
	`after` text,
	`created` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `vps2_audit_created` ON `vps2_audit` (`created`);--> statement-breakpoint
CREATE TABLE `vps2_entities` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`updated` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `vps2_kind` ON `vps2_entities` (`kind`);--> statement-breakpoint
CREATE TABLE `vps2_files` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`record_id` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`storage_key` text NOT NULL,
	`actor` text NOT NULL,
	`created` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `vps2_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
