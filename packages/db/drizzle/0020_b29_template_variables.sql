CREATE TABLE `template_configuration_audit` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`actor_user_id` varchar(36) NOT NULL,
	`revision` int unsigned NOT NULL,
	`changed_keys` json NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `template_configuration_audit_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `template_scan_cache` (
	`cache_key` varchar(64) NOT NULL,
	`descriptor` json NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `template_scan_cache_cache_key` PRIMARY KEY(`cache_key`)
);
--> statement-breakpoint
ALTER TABLE `builds` ADD `source_snapshot` json;--> statement-breakpoint
ALTER TABLE `projects` ADD `template_configuration` json;--> statement-breakpoint
ALTER TABLE `template_configuration_audit` ADD CONSTRAINT `template_configuration_audit_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;