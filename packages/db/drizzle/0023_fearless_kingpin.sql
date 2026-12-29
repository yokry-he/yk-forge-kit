-- V1-3 仅新增表，不需回填。停用入口、排空任务后可保留两表回退应用，详见多技术栈部署指南。
-- 任务主键为 UUID。项目和目标的联合外键防止跨项目关联，物理删除目标级联删除任务。
-- 目标锁内检查 pending/running 互斥，按项目时间查历史，按目标状态检查占用。
-- 发行版与固定错误码在结果可用时写入，开始和结束时间在对应状态转换前为 NULL。
-- created_at / updated_at 默认为插入时间，后者在状态变更时更新，供 Worker 恢复陈旧任务。
CREATE TABLE `host_setup_jobs` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`deploy_target_id` varchar(36) NOT NULL,
	`status` enum('pending','running','succeeded','failed') NOT NULL DEFAULT 'pending',
	`distro` varchar(16),
	`error_code` varchar(64),
	`started_at` timestamp(3),
	`finished_at` timestamp(3),
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	`updated_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `host_setup_jobs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
-- 日志随任务级联删除。seq 从 1 开始，任务行锁串行分配，联合主键支持增量读取。
-- stream 表示来源，content 只写固定进度与错误，ts 为记录时间，禁止输出凭据或远端原文。
CREATE TABLE `host_setup_log_chunks` (
	`job_id` varchar(36) NOT NULL,
	`seq` int unsigned NOT NULL,
	`stream` enum('stdout','stderr','system') NOT NULL,
	`content` text NOT NULL,
	`ts` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `host_setup_log_chunks_job_id_seq_pk` PRIMARY KEY(`job_id`,`seq`)
);
--> statement-breakpoint
ALTER TABLE `host_setup_jobs` ADD CONSTRAINT `host_setup_jobs_project_target_fk` FOREIGN KEY (`project_id`,`deploy_target_id`) REFERENCES `deploy_targets`(`project_id`,`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `host_setup_log_chunks` ADD CONSTRAINT `host_setup_log_chunks_job_id_host_setup_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `host_setup_jobs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `host_setup_jobs_project_idx` ON `host_setup_jobs` (`project_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `host_setup_jobs_target_status_idx` ON `host_setup_jobs` (`deploy_target_id`,`status`);
