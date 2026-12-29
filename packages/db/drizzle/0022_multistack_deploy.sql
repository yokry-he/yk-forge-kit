-- V1-2：已有目标和发布按静态模式读取，config 缺省为 NULL，不包含密钥或环境值。
-- 部署配置保存请求时快照，回滚沿用原发布快照。保留数仍由目标 retention 控制。
-- 容器日志直接引用目标，domain_id 可空，非空的 Caddy 域名外键仍按原规则级联。
-- 迁移及回退说明见 docs/zh-CN/multistack-deploy.md。
ALTER TABLE `runtime_log_sessions` MODIFY COLUMN `domain_id` varchar(36);--> statement-breakpoint
ALTER TABLE `deploy_targets` ADD `mode` enum('static','container','compose') DEFAULT 'static' NOT NULL;--> statement-breakpoint
ALTER TABLE `deploy_targets` ADD `config` json;--> statement-breakpoint
ALTER TABLE `deployments` ADD `mode` enum('static','container','compose') DEFAULT 'static' NOT NULL;--> statement-breakpoint
ALTER TABLE `deployments` ADD `config` json;
