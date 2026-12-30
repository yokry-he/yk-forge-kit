# 云厂商插件与云主机接入（V1-4）

导入的 SSH 目标默认使用静态模式。首次部署前可按[多技术栈部署指南](./multistack-deploy.md)切换为单容器或 Compose，预检主机并发布前后端。

「部署 → 云主机」支持**京东云 LAVM、腾讯云 Lighthouse、阿里云 SWAS** 的实例发现、SSH 目标导入和防火墙端口放行。**通用 SSH 主机**通过 SSH 连接任意 Linux 主机，手动填写地址与凭据，不调用任何云厂商 API。请通过「添加目标」配置这类主机。

> 权威文档为简体中文。本页属于功能实现阶段说明，英文对应版本待架构与术语稳定后补齐。

## 设计边界

- 云厂商能力封装在 `packages/cloud-providers`（`@forgekit/cloud-providers`）工作区包中，只依赖 `@forgekit/contracts` 与 `node:crypto`，不引入云厂商 SDK。
- API（NestJS）通过 `CloudProviderRegistry` 使用适配器；数据库只保存 AES-256-GCM 加密后的凭据密文，任何响应都不回显 AccessKey/SecretKey 明文。
- API 仅在处理当前请求时解密凭据，解析后清零明文缓冲区。响应中密钥全量掩码，账号标识按长度最多保留首尾各 4 位。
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
- 适配器保留原有错误类和 `code`，通过 `detail` 区分凭据、授权、地域等具体原因。API 对已分类的错误返回 `cloudError`，含 `reason`、`provider`、`action` 和经过过滤的 `providerCode`。缺少安全的操作名时使用实际调用的 API 动作。不转发厂商原始消息、请求签名、密钥或认证头。

## 云账号校验和操作失败

校验账号时也会请求实例列表。例如，京东云返回 `missing_permission` 且操作为 `lavm:describeInstances` 时，请在 IAM 中为调用身份授予包含该操作的最小权限策略，再重试。腾讯云和阿里云的实例查询操作分别是 `lighthouse:DescribeInstances` 和 `swas:ListInstances`。防火墙写入需要单独授权。项目角色和[本地管理员](./multistack-deploy.md#本机单管理员模式)权限均不能替代云厂商授权。

| `cloudError.reason` | 排查方法 |
| --- | --- |
| `invalid_credentials` | 核对凭据 ID 和令牌是否有效 |
| `signature_mismatch` | 检查密钥与 ID 是否配对 |
| `key_expired_or_disabled` | 检查密钥状态和有效期，必要时换用有效密钥 |
| `clock_skew` | 同步 API 所在主机时钟后重试 |
| `missing_permission` | 按提示的操作名核对京东云 IAM、腾讯云 CAM 或阿里云 RAM 策略 |
| `region_or_service_not_enabled` | 检查所选地域和服务开通状态 |
| `not_found` | 刷新当前地域的清单，确认资源仍存在 |
| `rate_limited` | 降低请求频率，稍后重试 |
| `network_unavailable` | 检查 API 主机到厂商接入点的网络 |
| `provider_error` | 按厂商错误码检查配额及服务状态 |

## JD Cloud LAVM 适配器

- 手动实现官方 `JDCLOUD2-HMAC-SHA256`（JD Cloud OpenAPI v2）签名，仅用 `node:crypto`，无 SDK。规范请求、签名头、`string to sign`、派生密钥链（`JDCLOUD2 + secret -> date -> region -> service -> jdcloud2_request`）与 `Authorization` 头格式均按官方 SDK 对齐。
- 注入式 `fetch` / 时钟 / nonce 便于确定性测试；默认调用 `https://lavm.jdcloud-api.com/v1/regions/{regionId}/...` 的 `DescribeInstances`、`DescribeInstance`、`DescribeFirewallRules`、`CreateFirewallRule`。
- `ensureFirewallPorts` 幂等：先列出已有规则，只创建缺失端口；同一次调用内对同一端口也不会重复创建。
- LAVM 实例列表中不含 CPU/内存/磁盘/操作系统字段（位于需额外联查的 Plan/Image 模型），因此这些归一化字段在 V1 保持 `null`；公网 IP、内网 IP、状态、创建时间等字段直接映射。
- 地域：`cn-north-1 华北-北京`、`cn-east-1 华东-宿迁`、`cn-east-2 华东-上海`、`cn-south-1 华南-广州`、`cn-hongkong-1 中国香港`。

## 腾讯云轻量应用服务器（Lighthouse）

- 选择 `tencent-lighthouse`，填写 SecretId（`secretId`）和 SecretKey（`secretKey`，密钥）。默认地域为广州。
- 适配器向 `https://lighthouse.tencentcloudapi.com/` 发送 JSON POST，版本 `2020-03-24`。使用 [TC3-HMAC-SHA256](https://cloud.tencent.com/document/api/213/30654) 签名，服务名为 `lighthouse`。签名日期从秒级时间戳按 UTC 计算，规范请求中的动作值转为小写，实际请求头保留 API 名称。
- `DescribeInstances` 按 Offset 和 Limit 分页，查询详情传 `InstanceIds` 数组。公网和内网地址各取首个，规格取 CPU、Memory 和 SystemDisk.DiskSize。创建中、启动失败、销毁中和冻结中分别映射到 `creating`、`failed`、`deleting` 和 `suspended`。
- [DescribeFirewallRules](https://cloud.tencent.com/document/product/1207/48252) 读取允许规则，使用协议、端口和来源生成稳定 ID。[CreateFirewallRules](https://cloud.tencent.com/document/api/1207/48254) 每次写一条 ACCEPT 规则并传入 CidrBlock。并发创建返回 `InvalidParameter.FirewallRulesDuplicated` 时计入已存在。
- 即使 HTTP 200 也检查 `Response.Error`。鉴权或权限错误归为 `auth_failed`，`RequestLimitExceeded*` 归为 `rate_limited`，`ResourceNotFound*` 归为 `not_found`。不支持或未开通的地域（含 `AuthFailure.InvalidRegion`）归为 `provider_error`，请核对实例所在地域。

| 支持的地域 | 地域 ID（与左侧顺序一致） |
| --- | --- |
| 广州、上海、北京、成都、南京、重庆、中国香港 | `ap-guangzhou`、`ap-shanghai`、`ap-beijing`、`ap-chengdu`、`ap-nanjing`、`ap-chongqing`、`ap-hongkong` |
| 新加坡、东京、首尔、曼谷、雅加达 | `ap-singapore`、`ap-tokyo`、`ap-seoul`、`ap-bangkok`、`ap-jakarta` |
| 法兰克福、硅谷、弗吉尼亚、圣保罗 | `eu-frankfurt`、`na-siliconvalley`、`na-ashburn`、`sa-saopaulo` |

## 阿里云轻量应用服务器（SWAS）

- 选择 `aliyun-swas`，填写 AccessKey ID（`accessKeyId`）和 AccessKey Secret（`accessKeySecret`，密钥）。默认地域为杭州。
- 先按目录校验地域，再向 `https://swas.<regionId>.aliyuncs.com/` 发送 RPC POST，版本 `2020-06-01`。按 [ACS3-HMAC-SHA256](https://www.alibabacloud.com/help/en/sdk/product-overview/v3-request-structure-and-signature) 签名。请求体为空，参数按名称排序并按 RFC 3986 编码。每次请求独立生成 nonce，签名覆盖 host 和全部 x-acs-* 头。
- [ListInstances](https://help.aliyun.com/zh/simple-application-server/developer-reference/api-swas-open-2020-06-01-listinstances) 和 ListFirewallRules 按 PageNumber、PageSize 分页。实例详情使用 JSON 数组字符串 `InstanceIds`。规格读取 ResourceSpec，系统名称优先使用 ImageName，其次使用 OsType。重置和升级中显示为重建中，禁用显示为已暂停。
- **[CreateFirewallRule](https://help.aliyun.com/zh/simple-application-server/developer-reference/api-swas-open-2020-06-01-createfirewallrule) 只能向所有 IPv4 地址放行。** 单端口按 `80/80` 格式提交。任一端口指定了 `0.0.0.0/0` 以外的来源，整批返回 `unsupported`，不会写入任何规则。需要限制来源时请在厂商控制台单独配置。
- AccessKey、签名、安全令牌或权限错误归为 `auth_failed`，`Throttling*` 归为 `rate_limited`，`InvalidInstanceId.NotFound` 或 HTTP 404 归为 `not_found`。地域与接入地址不符、规则数量达上限分别提示核对地域或检查配额。`FirewallRuleAlreadyExist` 计入已存在。

| 支持的地域 | 地域 ID（与左侧顺序一致） |
| --- | --- |
| 杭州、上海、北京、深圳、青岛 | `cn-hangzhou`、`cn-shanghai`、`cn-beijing`、`cn-shenzhen`、`cn-qingdao` |
| 张家口、呼和浩特、成都、广州、中国香港 | `cn-zhangjiakou`、`cn-huhehaote`、`cn-chengdu`、`cn-guangzhou`、`cn-hongkong` |
| 新加坡、东京、硅谷、法兰克福 | `ap-southeast-1`、`ap-northeast-1`、`us-west-1`、`eu-central-1` |

## 查询和放行行为

腾讯云和阿里云校验账号时只查询一条实例记录，无实例也可校验成功。常规列表每页最多 100 条，按原始记录数和 TotalCount 翻页。两家均将 HTTP 429 映射为限流，5xx 提示稍后重试。默认每次请求超时 10 秒。服务不转发厂商错误原文。

防火墙列表仅展示允许访问的 TCP、UDP 规则。TCP+UDP 拆为两行，拒绝规则和其他协议不参与放行判断。匹配时同时检查协议、来源和端口，`80`、`80/80`、`80-80` 等价，已覆盖端口的区间也视为存在。来源默认 `0.0.0.0/0`。按顺序创建缺失项，返回 `created` 和 `alreadyPresent`。多端口写入没有跨请求事务，途中失败时已创建的规则仍有效，重试会先重新查询。规则存在不代表操作系统防火墙已放行或应用已监听。

## REST API

云账号与部署目标同属项目作用域，统一挂在 `/api/v1/projects/:id` 下，由 `ProjectApiGuard` 与 `deploy:read` / `deploy:manage` 权限控制：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/cloud-providers` | 按顺序返回京东云、腾讯云、阿里云、通用 SSH 的元数据 |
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

点击「添加云账号」后，厂商选择器只列出支持实例发现且已开放的厂商。凭据标签、密码输入、默认地域均来自目录。切换厂商或取消时清空已填凭据。账号行展示厂商名称和掩码标识。选择账号后可按该厂商地域加载实例、导入 SSH 目标、查看防火墙并放行 80、443 或自定义 TCP 端口。所有选择器使用 Element Plus。导入后，「一键准备环境」默认折叠每步命令，点击步骤摘要或用 Enter、空格键展开核对。

API 按厂商目录检查账号所需字段，拒绝未知凭据字段、缺失的必填值和目录外地域（HTTP 400）。既有京东云账号沿用原字段及加密格式。V1-4 无新增数据库迁移。降级前请先移除新增厂商的账号并确认目标关联，旧版注册表无法解析这两类账号。

## 新增供应商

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
corepack pnpm --filter @forgekit/console exec vitest run test/cloud-hosts.test.ts test/deployments-page.test.ts
```

首次启用云账号需按既有数据库流程应用 V1-1 的迁移 `0021_complete_captain_marvel.sql`，应用启动不自动迁移。

V1-4 使用官方签名向量和注入的模拟 HTTP 响应验证腾讯云、阿里云适配器，未访问真实云账号，也未实际修改防火墙。上线前请使用隔离测试实例核对实际地域、权限、返回字段和端口连通性。京东云同样尚未完成真实账号联调。
