# 数据备份与恢复（B27）

中文为权威指南，英文待公开发布前补齐。实现边界见 [ADR-0021](../adr/0021-backup-restore.md)。工具不自动迁移、启动服务、连接云平台或修改 `.git`。

## 备份范围与一致性

包含 `DATABASE_URL` 指定库的全部业务表、数据、Drizzle 迁移记录、routines、triggers、events，以及 `FORGEKIT_ARTIFACT_DIR` 中的已提交制品（静态站、微信/支付宝二维码、APK/AAB 等）。使用 MySQL 8.0 `mysqldump --single-transaction --routines --triggers --events --hex-blob --set-gtid-purged=OFF --no-tablespaces --skip-add-locks`，只支持 InnoDB。SQL 和每个制品文件分别 gzip 压缩，保留路径与空目录；恢复权限为目录 0700、文件 0600，不保留 UID/GID/mtime。API/Worker/预览进程须有权读取恢复目录。

**必须先进入维护窗口：阻止全部 API 写入，排空并停止所有 Worker/上传/部署/制品清理消费者，禁止其他进程写入及 DDL，再备份。** single-transaction 保证 InnoDB dump 一致性，数据库与文件系统没有共享快照；清单行数也不是 dump 的同一事务。前后计数/目录清单检查只能发现部分并发修改，无法识别相同行数的更新，不能代替停写。备份结束后恢复服务并检查 ready。

不备份：

- `FORGEKIT_BUILD_WORKSPACE_DIR`、临时生成源码、node_modules、pnpm/Gradle/SDK/Docker 缓存和镜像：可重建；独立源码须另行版本控制。
- 制品根下 `<构建 UUID>/.staging-<UUID>` 未完成目录（已提交快照内的同名前缀内容正常备份）、Worker 临时目录、SSH identity、上传/签名临时凭据。
- Redis/BullMQ 队列：只含任务引用。恢复时保持消费者停止，人工核对失联/待执行任务，不能把旧 Redis 直接接入恢复库。
- `.env`、进程环境、主加密密钥、主机配置；Keycloak/其他 IdP、远端站点 releases/current/environments、Caddy 证书和配置：各系统须独立备份。

拒绝符号链接、硬链接和特殊文件，不跟随链接读取宿主凭据。制品根必须在仓库外，备份与制品路径不能互相包含。备份目录须由运维独占，禁止在校验与恢复之间修改内容。

## 主密钥必须分离保存

`FORGEKIT_DEPLOY_ENCRYPTION_KEY` 是 64 位 hex 的 AES-256-GCM 主密钥。**主密钥绝不进入备份，必须在独立密钥管理器/离线保险库安全备份，否则恢复后的部署私钥、环境秘密及上传/签名凭据无法解密。** 不要将它写入业务表、制品或工作区。配置密钥时工具只记录解码后 SHA-256 前 24 位 hex 指纹；流式扫描输入中的已知 hex/raw/base64 表示，发现误放即失败并清理未完成备份。这不能保证发现任意编码，不能替代正确存储。

恢复时缺少密钥、没有原指纹或指纹不同会打印固定 WARNING，不阻止数据恢复。恢复服务前须从独立渠道核对原密钥；指纹不能恢复密钥，工具不解密业务秘密。备份仍可能含其他敏感数据，gzip 不是加密；异地副本须另行加密、限制访问，不能和主密钥存放一起。

## 准备与配置

Node.js >=22，在仓库根目录运行，无须 build。宿主模式需在 PATH 安装与服务端匹配的 **Oracle MySQL 8.0** `mysql`、`mysqldump`；MariaDB mysqldump 不兼容相同参数。容器模式复用已有 MySQL 容器内客户端，无须宿主安装。

工具只读取已导出的环境，**不自动加载 `.env`**。通过秘密管理器/受保护的环境文件注入 URL、制品目录和可选主密钥。数据库密码走 `MYSQL_PWD` 子进程环境，SQL 走 stdin，均不放 argv；不打印原始客户端诊断。管理员/同账号进程仍可读取环境，须使用专用运维账号。

| 参数 | 环境变量 | 默认值/含义 |
| --- | --- | --- |
| 无 URL 参数 | `DATABASE_URL` | 必需；mysql://用户:URL编码密码@主机:端口/库名，不接受 query/hash |
| `--artifacts-dir` | `FORGEKIT_ARTIFACT_DIR` | create/restore 必需，源/目标制品目录 |
| `--destination` | `FORGEKIT_BACKUP_DIR` | `./backups`，备份父目录 |
| `--container` | `FORGEKIT_BACKUP_MYSQL_CONTAINER` | 未设用宿主客户端；设置则 docker exec 容器内客户端 |
| `--keep-last` | `FORGEKIT_BACKUP_KEEP_LAST` | `7`；0 禁用数量限制 |
| `--max-days` | `FORGEKIT_BACKUP_MAX_DAYS` | `0` 禁用年龄限制；正整数天 |
| 无参数 | `FORGEKIT_BACKUP_GIT_REVISION` | 可选提交 SHA；回退到 GITHUB_SHA，再无则 null，不读取 .git |
| `--database` | 无 | 覆盖 URL 中的库名，演练时明确指定 scratch 库 |
| `--backup` | 无 | verify/restore 必需，完整备份目录路径 |
| `--yes-overwrite` / `--force` | 无 | 明确允许覆盖非空目标，默认拒绝 |

容器模式下 URL 从**容器内部**访问，MySQL 自身容器应使用 `127.0.0.1:3306`，不能用宿主映射的 33306。数据库名/表名仅支持 1–64 位 ASCII 字母、数字、下划线。备份账号需 SELECT、SHOW VIEW、TRIGGER、EVENT 和读取 routines 所需权限（依版本/对象所有者可能需 SHOW_ROUTINE）；不需 PROCESS/FILE/RELOAD。恢复账号需指定目标库的建库、DDL、INSERT、routine/trigger/event 权限；覆盖另需 DROP。由 DBA 按实际实例授权，日常备份不使用管理员账号。

## 创建、验证与保留

先停写，安全导出实际 `DATABASE_URL` 和主密钥，再运行：

```bash
export FORGEKIT_ARTIFACT_DIR=/workspace/forgekit-data/artifacts
export FORGEKIT_BACKUP_DIR=/workspace/forgekit-data/backups
pnpm backup:create --keep-last 7 --max-days 30
# 替换为 backup_created 输出的实际目录
pnpm backup:verify --backup /workspace/forgekit-data/backups/backup-时间戳-UUID
```

格式 v1：`backup-<UTC 时间戳>-<UUID>/` 内含 `database.sql.gz`、`artifacts/<序号>.gz`、`manifest.json` 和 `manifest.sha256`。清单记录时间、应用版本、可选提交、源数据库、全部迁移 SQL 哈希/时间戳、全表行数、密钥指纹、文件路径、压缩前后大小和 SHA-256。verify 解压读取全部分件，检查清单摘要、格式、路径、文件类型、文件集合和压缩前后摘要，不访问数据库。

先写 `.incomplete-*` 临时目录，完整校验后原子 rename 发布；失败不执行保留清理。数量/年龄同时配置时，超过任一限制即删除，始终保留最新完整备份。`--keep-last 0 --max-days 0` 禁用清理。仅清理工具命名且完整校验通过的目录，损坏、未知、链接和未完成目录不自动删除。保留检查会读取旧备份全部内容，需预留 I/O 和时间。

父目录 `.backup.lock` 阻止并发备份/保留；正常失败也清理锁。SIGKILL/断电可能残留锁和临时目录，确认无进程后再人工清理。建议每日备份、至少每月演练，按实际 RPO/RTO/容量设保留窗口。将完整目录复制至异机/异地受控加密存储，复制后再次 verify；本机保留不管理异地副本。SHA-256 只能发现意外损坏，不能认证来源；攻击者可同时改数据与清单，故只恢复可信副本。

## 恢复与演练

恢复前停止目标 API、Worker、预览与清理任务，保留目标当前数据库/制品的独立快照，核对主密钥和应用版本。**force 会 DROP/重建整个目标库并删除旧制品，误选库不可撤销。** 任一目标非空均默认拒绝；系统数据库始终拒绝。

优先恢复到独立库/目录。安全设置 `DATABASE_URL` 为本地 `127.0.0.1:33306` 的连接，并确保账号有 scratch 库必要权限，然后：

```bash
pnpm backup:verify --backup /workspace/forgekit-data/backups/backup-时间戳-UUID
pnpm backup:restore \
  --backup /workspace/forgekit-data/backups/backup-时间戳-UUID \
  --database forgekit_restore_drill \
  --artifacts-dir /workspace/forgekit-data/artifacts-drill
# 只有明确允许销毁已有演练目标数据时，才追加 --yes-overwrite
```

恢复在任何目标写入前完整 verify，并精确比较本地 journal 与清单。制品先解压至目标父目录私有暂存目录，SQL 导入指定目标库（dump 不带 --databases）。导入后比较 `__drizzle_migrations` 全部哈希/时间戳与 journal，逐表打印 `row_count ... expected=... actual=...`；不匹配退出非零，不自动补迁移。全部通过才替换制品。每个制品已核对压缩前后摘要。用户自建跨库 view/routine/event、DEFINER、账号/授权须 DBA 单独审查；工具不重写 SQL 中任意数据库引用、不恢复 MySQL 账号。

演练确认 `restore_complete ... migrations=matched`、全表计数和制品摘要。可用独立测试 API/预览连接 scratch 库/目录，核验项目、环境变量名称和下载；主密钥独立注入，不输出秘密值。不启动可访问真实 SSH/微信/支付宝/签名资源的消费者，不接原 Redis。核验后操作者清理 scratch 库/目录。

正式恢复同样操作，使用核对过的目标及必要的 `--yes-overwrite`，不能覆盖唯一原始备份。没有跨数据库/文件系统的整体事务：DDL/import 失败可能已修改数据库，制品仍保持原状；保持维护状态，修复原因后明确覆盖重试或用覆盖前快照恢复。成功后核对密钥、路径、旧任务及远端 current，再启动服务检查 ready 与业务流程。旧备份需先使用匹配的应用版本恢复，升级另走迁移审批。

## 每日 systemd 调度

提供 [service](../../ops/backup/forgekit-backup.service) 和 [timer](../../ops/backup/forgekit-backup.timer)，每天服务器本地时间 03:15 起随机延迟至多 10 分钟；Persistent 会补执行停机错过的计划。示例默认未启用，配置步骤：

1. 专用 forgekit 用户部署至 `/opt/yk-forge-kit`；确认 `/usr/bin/node` 为 Node 22+、PATH 有 MySQL 8 客户端。容器模式另需 Docker 权限，Docker socket 等同高权限，优先使用宿主客户端。
2. 准备归专用用户所有、0700 的 `/srv/forgekit/backups` 和现有 `/srv/forgekit/artifacts`；按部署修改 unit 的用户、路径、ReadOnlyPaths/ReadWritePaths。
3. root 管理、0600 的 `/etc/forgekit/backup.env` 使用 systemd EnvironmentFile 语法（无 export），包含上述环境变量及独立注入的主密钥，不能置于备份目录。systemd 在切换运行用户前读取它。
4. 提供受保护、可执行、幂等的 `/etc/forgekit/backup-quiesce` 和 `/etc/forgekit/backup-resume`。前者阻止写入、排空并停掉全部任务与清理进程，等待完成再返回，失败须非零；后者恢复维护前状态，处理停写/备份失败。钩子以 forgekit 用户执行；需要 systemctl 时仅授权具体服务操作或使用既有维护接口，不授任意 sudo。缺少钩子会失败关闭；停止一个 API 不能代表全系统停写。
5. 安装、先手工验证再启用：

```bash
sudo install -m 0644 ops/backup/forgekit-backup.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start forgekit-backup.service
sudo systemctl enable --now forgekit-backup.timer
systemctl list-timers forgekit-backup.timer
journalctl -u forgekit-backup.service
```

ExecStopPost 在失败时也执行恢复钩子，断电仍需主机恢复检查；自写钩子不能打印凭据。监控 unit 失败与最近完整备份时间，并单独安排异地复制及演练，不能只检查 timer 已启用。停用用 `systemctl disable --now forgekit-backup.timer`，保留数据和密钥。

## 故障排查与验证

- `mysql*_start_failed`：检查 PATH 客户端或容器运行状态。
- `mysql*_failed_check_connection_permissions_and_client_version`：检查 URL 编码、内部/宿主端口、账号权限、客户端版本和 routines/events 权限。开启 binary log 的实例恢复 trigger/function 还可能需要额外权限或由 DBA 审查信任策略；CLI 不修改全局配置。工具隐藏原始诊断；在可信终端排查，勿将凭证/SQL 贴入 Issue。
- `migration_state_mismatch` / `migration_journal_mismatch_use_matching_app_revision`：库未完整迁移、提交不匹配或 SQL 被改；核对审批和应用版本，不跳过校验。
- `manifest_checksum_mismatch` / `backup_checksum_mismatch` / `backup_size_mismatch`：复制不完整或损坏，从另一可信副本恢复，不能手改摘要绕过校验。
- `target_not_empty...`：核对目标，优先新 scratch 目标；明确允许销毁才增加确认参数。
- `encryption_key_found_in_backup_input`：密钥误入输入，移出数据/制品并核对泄露范围，不能通过取消扫描绕过。
- `source_changed_pause_all_writers`：核对其他消费者、DDL 和清理进程后重新备份。
- `unsafe_*` / `unexpected_backup_entries`：链接、特殊文件、危险路径或多余文件，先核对来源，不往正式备份目录塞其他文件。
- 锁残留/磁盘满/权限问题：确认无并发任务、预留 SQL/gzip/制品暂存空间，勿删除活动锁或原备份；部分恢复后保持维护状态再重试。

```bash
pnpm test:backup
pnpm typecheck
pnpm db:migrations:check
# 先按 mysql-integration-testing.md 准备一次性测试环境
# DBA 仅在一次性实例授权：GRANT ALL ON `forgekit_b27_%`.* TO 'forgekit_test'@'%';
# 仅一次性测试实例还需：SET GLOBAL log_bin_trust_function_creators=1;
# 安装宿主 MySQL 8 客户端；或设置容器变量并将 URL 改为容器内部地址
FORGEKIT_DB_INTEGRATION=1 pnpm --filter @forgekit/db exec vitest run test/backup.mysql.test.ts
```

测试只接受回环 forgekit_test 库/账号连接，在随机 forgekit_b27_source_* / forgekit_b27_target_* 独立库往返并清理自身数据，比较全表行数、制品摘要、routines/triggers、覆盖拒绝及导入后迁移失配。既有 mysql-integration CI 使用 MySQL 8 服务容器内客户端，无须安装宿主客户端或云凭据；仅该一次性实例开启 log_bin_trust_function_creators，避免向测试账号授 SUPER，不能照搬到生产。
