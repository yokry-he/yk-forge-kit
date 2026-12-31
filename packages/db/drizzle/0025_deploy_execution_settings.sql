-- 动态部署将慢速下载、构建与短时启动分开计时。三个新增字段均允许 NULL，旧行无需回填。
-- timeouts 为 JSON 对象，upload/build/pull/start/health 分别表示对应阶段的整数秒数。
-- 整列 NULL 或缺失的阶段继承 Worker 设置。mirrors 为 JSON 对象，preset 可为 disabled、
-- china 或 custom，自定义 urls 仅允许不含凭据的镜像源。NULL 默认关闭，静态部署忽略两列。
-- deadline_at 为 Worker 领取时确定的总截止时间（毫秒精度），防止重启后按新配置提前判定失联。
-- 待领取、历史任务为 NULL。旧运行任务从 updated_at 起按原 330 秒预算恢复，另计宽限期。
-- 无新增唯一性、引用或级联约束。按目标主键读写及行锁，恢复扫描复用状态与更新时间索引。
-- 升级前备份并排空任务，先迁移再启用新代码。降级前同样排空任务并保留新增列。
-- 升降级与验证详见 docs/zh-CN/multistack-deploy.md。
ALTER TABLE `deploy_targets` ADD `timeouts` json;--> statement-breakpoint
ALTER TABLE `deploy_targets` ADD `mirrors` json;--> statement-breakpoint
ALTER TABLE `deployments` ADD `deadline_at` timestamp(3);
