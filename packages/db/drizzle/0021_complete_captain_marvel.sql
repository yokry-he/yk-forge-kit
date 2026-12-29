CREATE TABLE `cloud_accounts` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`provider` varchar(64) NOT NULL,
	`name` varchar(150) NOT NULL,
	`default_region` varchar(64) NOT NULL,
	`encrypted_credentials` text NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `cloud_accounts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cloud_audit` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`account_id` varchar(36),
	`target_id` varchar(36),
	`instance_id` varchar(128),
	`actor_user_id` varchar(36) NOT NULL,
	`action` varchar(24) NOT NULL,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `cloud_audit_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `deploy_targets` ADD `cloud_provider` varchar(64);--> statement-breakpoint
ALTER TABLE `deploy_targets` ADD `cloud_account_id` varchar(36);--> statement-breakpoint
ALTER TABLE `deploy_targets` ADD `cloud_region` varchar(64);--> statement-breakpoint
ALTER TABLE `deploy_targets` ADD `cloud_instance_id` varchar(128);--> statement-breakpoint
ALTER TABLE `cloud_accounts` ADD CONSTRAINT `cloud_accounts_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cloud_audit` ADD CONSTRAINT `cloud_audit_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `cloud_accounts_project_idx` ON `cloud_accounts` (`project_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `cloud_audit_project_time_idx` ON `cloud_audit` (`project_id`,`created_at`);