# 云厂商插件架构（V1-1）

导入的 SSH 目标默认使用静态模式。首次部署前可按[多技术栈部署指南](./multistack-deploy.md)切换为单容器或 Compose，预检主机并发布前后端。

V1-1 引入可插拔的云厂商适配层。第一个实现是**京东云轻量云主机（LAVM）**，用于发现实例、一键导入为 SSH 部署目标并放行防火墙端口；同时提供仅元数据的**通用 SSH 主机**条目，保留既有的「自有 Linux 主机」部署能力。业务源码不直接依赖任何云厂商 SDK，外部服务一律通过能力接口接入。

> 权威文档为简体中文。本页属于功能实现阶段说明，英文对应版本待架构与术语稳定后补齐。

## 设计边界

- 云厂商能力封装在 `packages/cloud-providers`（`@forgekit/cloud-providers`）工作区包中，只依赖 `@forgekit/contracts` 与 `node:crypto`，不引入云厂商 SDK。
- API（NestJS）通过 `CloudProviderRegistry` 使用适配器；数据库只保存 AES-256-GCM 加密后的凭据密文，任何响应都不回显 AccessKey/SecretKey 明文。
- 凭证解密后只用于一次对云平台的调用，随后立即从内存清零；公网响应统一做掩码（Secret 全量掩码，Access Key 前后各保留 4 位）。
- `packages/contracts/src/cloud.ts` 定义前后端共享的 zod 契约（供应商目录、云账号、实例、防火墙规则、放行端口、导入目标）。

## 供应商接口

`CloudProviderAdapter` 是唯一的集成契约：

```ts
interface CloudProviderAdapter {
  readonly metadata: CloudProviderMetadata; // id/名称/描述/能力开关/地域/凭据字段
  validateCredentials(credentials, region?): Promise<void>;
  listInstances(credentials, region): Promise<CloudInstance[]>;
  getInstanceDetail(credentials, region, instanceId): Promise<CloudInstance>;
  listFirewallRules(credentials, region, instanceId): Promise<CloudFirewallRule[]>;
  ensureFirewallPorts(credentials, region, instanceId, ports): Promise<EnsureFirewallPortsResponse>;
}
```

- `CloudInstance` / `CloudFirewallRule` / `EnsureFirewallPort*` 均为规范化的中立形状，由适配器负责把厂商原始字段映射过来（如 LAVM 的 `innerIpAddress -> privateIp`、`ruleProtocol -> protocol`、`port "80/80" -> portRange`）。
- 错误统一为带 `code` 的类型化错误：`auth_failed`、`not_found`、`rate_limited`、`network_unavailable`、`unsupported`，映射到对应 HTTP 状态（400/404/429/503/400）。错误消息**绝不包含密钥明文**。

## JD Cloud LAVM 适配器

- 手动实现官方 `JDCLOUD2-HMAC-SHA256`（JD Cloud OpenAPI v2）签名，仅用 `node:crypto`，无 SDK。规范请求、签名头、`string to sign`、派生密钥链（`JDCLOUD2 + secret -> date -> region -> service -> jdcloud2_request`）与 `Authorization` 头格式均按官方 SDK 对齐。
- 注入式 `fetch` / 时钟 / nonce 便于确定性测试；默认调用 `https://lavm.jdcloud-api.com/v1/regions/{regionId}/...` 的 `DescribeInstances`、`DescribeInstance`、`DescribeFirewallRules`、`CreateFirewallRule`。
- `ensureFirewallPorts` 幂等：先列出已有规则，只创建缺失端口；同一次调用内对同一端口也不会重复创建。
- LAVM 实例列表中不含 CPU/内存/磁盘/操作系统字段（位于需额外联查的 Plan/Image 模型），因此这些归一化字段在 V1 保持 `null`；公网 IP、内网 IP、状态、创建时间等字段直接映射。
- 地域：`cn-north-1 华北-北京`、`cn-east-1 华东-宿迁`、`cn-east-2 华东-上海`、`cn-south-1 华南-广州`、`cn-hongkong-1 中国香港`。

## REST API

云账号与部署目标同属项目作用域，统一挂在 `/api/v1/projects/:id` 下，由 `ProjectApiGuard` 与 `deploy:read` / `deploy:manage` 权限控制：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/cloud-providers` | 供应商目录（含 LAVM、Generic SSH 及即将上线提示） |
| GET | `/cloud-accounts` | 列出云账号（凭据掩码） |
| POST | `/cloud-accounts` | 添加云账号（AK/SK + 默认地域，落库前加密） |
| DELETE | `/cloud-accounts/:accountId` | 删除账号，并解除已导入目标的云关联 |
| POST | `/cloud-accounts/:accountId/validate` | 用账号凭据校验并记录审计 |
| GET | `/cloud-accounts/:accountId/instances?region=...` | 列出实例 |
| POST | `/cloud-accounts/:accountId/instances/:instanceId/import-target?region=...` | 导入实例为部署目标（复用 SSH 目标校验，host 缺省用公网 IP） |
| GET | `/cloud-accounts/:accountId/instances/:instanceId/firewall?region=...` | 列出防火墙规则 |
| POST | `/cloud-accounts/:accountId/instances/:instanceId/firewall/ensure?region=...` | 幂等放行端口（80/443/自定义） |

写操作（create/validate/import/ensure/delete）都会写入 `cloud_audit` 审计并受 `cloud-write` 限流。加密使用 `FORGEKIT_DEPLOY_ENCRYPTION_KEY`，AAD 为 `cloud-account:[projectId,accountId]`，与 B12/B14/B17/B18/B20/B21 的用途隔离。

## 控制台（Vue 3）

「部署」页新增「云主机」卡片：查看供应商目录、添加/校验/删除京东云账号（掩码展示）、按地域加载 LAVM 实例、一键导入为部署目标（弹窗收集 SSH 字段）、查看防火墙并一键放行 80/443/自定义端口。地域/账号选择使用 Element Plus 的 `el-select` 弹出层（非原生 `<select>`），自带键盘、点击外部关闭与近底部翻转；深浅色与主题变量由现有 `theme.css` 映射。内容全部置于卡片容器内，含加载/空/错误态与 zh-CN/en 双语。

## 新增供应商（后续腾讯云 Lighthouse / 阿里云 SWAS）

新增供应商不改动 API / 数据库 / 控制台骨架，只需三步：

1. 在 `packages/cloud-providers/src/` 新增适配器，实现 `CloudProviderAdapter`（含 `metadata` 与五个方法），把厂商字段映射到 `@forgekit/contracts` 的中立形状；
2. 在 `createDefaultCloudProviderRegistry` 中 `registry.register(...)` 注册（可加 `{ fetch }` 注入以便测试）；
3. 若供应商能力有限，参照 `GenericSshProvider` 将 `supportsInstanceDiscovery` / `supportsFirewallManagement` 置为 false，并对不支持的方法抛出 `CloudUnsupportedError`。

控制台通过供应商目录自动渲染，无需为每个新供应商改动；如需在目录中占位「即将上线」，把 `metadata.comingSoon` 置为 true 即可。每个新供应商需配套单元测试（签名/字段映射/幂等/错误映射）。

## 验证

```bash
corepack pnpm build
corepack pnpm typecheck
corepack pnpm test
corepack pnpm db:migrations:check
corepack pnpm e2e:typecheck
# 仅新增的安全/云供应商单元测试
corepack pnpm --filter @forgekit/cloud-providers exec vitest run
corepack pnpm --filter @forgekit/api exec vitest run test/cloud.test.ts
corepack pnpm --filter @forgekit/console exec vitest run test/cloud-hosts.test.ts
```

新增迁移 `0021_complete_captain_marvel.sql` 需按既有数据库流程审查并显式执行，应用启动不迁移。签名算法与 LAVM 字段映射来自官方 Python/Node/Go SDK，但未在真实京东云账号上做端到端联调，上线前需以一次性测试账号核对 LAVM 响应字段与防火墙放行状态。
