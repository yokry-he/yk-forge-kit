# 控制台端到端测试（B28）

Playwright 测试位于根目录 `e2e/`，只运行 Chromium。它连接**已运行的本机测试栈**，`pnpm e2e` 不会启动、迁移或重配 MySQL、Keycloak、API、Worker 与预览进程。

## 本地运行

先按 [本地 Docker 构建与预览](./local-docker-preview.md) 和 [Keycloak 联调](./keycloak-development.md) 准备隔离开发环境：MySQL 已迁移、Redis 可用，API 与控制台均为 OIDC 模式；Worker 为非 root 用户运行的真实 Docker runner，预拉 `node:22`，开发安装网络为 `outbound`。API、Worker、预览进程使用相同数据库与制品目录。需要可用的 `FORGEKIT_DEPLOY_ENCRYPTION_KEY`（按既有配置生成的 32 字节十六进制主密钥），不要把它传入构建容器。

默认控制台为 `http://localhost:5173`，API 为 `127.0.0.1:3001`，预览为 `127.0.0.1:3002`，Keycloak 为 `127.0.0.1:18080`。本机 Vite 可能仅监听 IPv6 `::1`，因此不要把控制台默认地址替换为 `127.0.0.1`；CI 则显式监听 IPv4。预览配置为 `FORGEKIT_PREVIEW_BASE_URL=http://preview.localhost:3002`。

```bash
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm e2e
```

Linux 缺少浏览器系统库时，先由有权限的用户运行 `pnpm exec playwright install --with-deps chromium`。测试自身的类型检查为 `pnpm e2e:typecheck`，仅列出测试可运行 `pnpm e2e --list`。`pnpm e2e:test:privacy` 无需本机栈或账号，用哨兵凭据检查失败 SSE console 位置、操作错误与凭证字段的报告脱敏；该回归检查也在 E2E CI job 中执行。

`pnpm e2e projects.spec.ts` 使用 Chromium 和页面/API 桩直接验证创建 helper，无需本机栈或账号；覆盖检测完成后隐藏的零字段表单与可见的默认值字段。helper 等待表单挂载、`aria-busy="false"` 和 `data-ready="true"`，再确认继续按钮可用；不要求空表单可见。这些回归测试也包含在 `pnpm e2e` 中。

可设置 `PLAYWRIGHT_BROWSERS_PATH="$PWD/.playwright-browsers"` 使用仓库下的本地浏览器缓存（安装和运行时须保持一致）；该目录以及本地 `.corepack/`、`.corepack-home/`、`.cache/` 均已忽略，不得提交。

测试账号通过环境变量提供，任选其一：

| 变量 | 用途 |
| --- | --- |
| `E2E_USER` / `E2E_PASSWORD` | 已有普通测试账号；也接受 `DEMO_USER` / `DEMO_PASSWORD`。测试不会删除已有账号或其 AI 配置 |
| `FORGEKIT_KEYCLOAK_ADMIN_USER` / `FORGEKIT_KEYCLOAK_ADMIN_PASSWORD` | 未提供普通账号时，通过 Admin API 创建随机账号及随机密码，Worker 级测试夹具结束时删除 Keycloak 账号；管理员仅用于引导，不用于产品登录 |
| `FORGEKIT_KEYCLOAK_URL` | Keycloak origin，默认 `http://127.0.0.1:18080`，仅接受回环地址；realm 固定 `forgekit-dev`、客户端固定 `forgekit-web` |
| `E2E_BASE_URL` | 覆盖控制台地址，默认 `http://localhost:5173`；必须与控制台 OIDC 回调配置一致 |

通过受信任的终端会话导出凭据，不要把值粘贴进命令示例、源码或 PR。测试不读取任何本地凭据文件；若自行加载 `.env.oidc.dev`，需在终端中将其 `FORGEKIT_OIDC_ADMIN_*` 名称映射到上述 `FORGEKIT_KEYCLOAK_ADMIN_*`，不要提交映射后的值。测试使用真实登录页「前往登录」，由产品完成授权码 + PKCE，不使用 SPA 密码授权。

## 覆盖范围

1. OIDC 登录与 API 账户同步 → 新手向导确认 Vue Web → 唯一项目配置 → 真实 Docker 构建成功及日志 → 创建预览 → 在新页面断言模板标题和欢迎正文，验证实际 Vue 页面已渲染。
2. 独立项目提交 `e2e:unsupported-source`。现有 Docker 来源适配器在安装前拒绝它，Worker 写入 `failed` / `unknown` 诊断；断言「失败诊断：暂未识别失败原因」和「查看完整日志」，点击后日志区域获得焦点并进入视口。此故障没有匹配日志，不覆盖匹配行高亮分支；该分支仍由组件测试覆盖。它不修改共享 Worker、镜像或安装网络，也不增加生产模板。
3. 登录态用户中心、项目列表、手动创建、新手向导、资产中心、项目详情及主导航烟测；未捕获的页面异常和应用 console error 导致失败。忽略浏览器资源加载噪声与 Vite 连接噪声，页面关键内容仍须通过断言。

三个测试单进程顺序执行，无自动重试；单次成功构建最多等待 5 分钟，套件总上限 9 分钟。可用 Playwright 的 `--grep` 单独运行任一流程。项目与构建记录保留用于排查；测试反复运行会增加本机测试数据库与制品数据，请仅使用可丢弃的开发环境并按既有管理流程清理。已有普通账号的可选 AI 设置可能参与推荐，向导确认时会明确选择 Vue Web；新建账号默认使用关键词推荐。

新手创建继续使用普通 `vue-web` 模板。创建 helper 等待变量表单结束检测且配置有效后再继续：零字段无需填写，有字段且默认值合法时直接使用默认值；不依赖 `var-fixture`，也不绕过检测或校验错误。

创建 helper 在点击前监听 `POST /api/v1/projects`，分别检查 10 秒内发出请求、20 秒内收到响应，并在 HTTP 失败时报告状态与脱敏响应体、附带页面错误提示。详情路由及标题使用 API 返回的 slug/name，不假设输入名等于 slug。创建只保存配置，不等待 CLI；源码准备与真实 Docker 构建由后续构建流程验证。

若 `BeginnerModeView` 的 `ElForm` 报 `renderSlot` 读取空对象的 `ce`，应核对浏览器模块图：应用 renderer 与 Element Plus 必须导入同一份 Vue runtime。曾复现运行中的 Vite 缓存混用两份 runtime，创建已返回 201 仍在组件卸载时报错。控制台配置显式去重 Vue，并将 Vue、路由、Pinia 与 Element Plus 一起预构建；更新配置后须让 Vite 重启并重新打开页面。若依赖安装或其他进程覆盖了运行中服务的 `node_modules/.vite`，先停掉共享缓存的进程，再以 `pnpm --filter @forgekit/console dev --force` 重建，勿靠延长详情等待掩盖渲染错误。`data-testid` 属性无需改变表单结构或中文文案。

## CI 与诊断产物

新增 CI job 名为 `e2e`，独立使用 MySQL 8.0、Redis 7、Keycloak 26.8.2、Node 22，启动 API、Docker Worker、Vite 与预览服务器并探测就绪。制品与工作目录使用 runner 上独立临时目录；测试后停止进程。仅此 job 安装 Chromium 系统依赖；20 分钟为安全超时，测试本身受上述较短期限限制。

某些环境把 `preview.localhost` 及其子域解析为 `198.18.0.1`。配置中的 Chromium `--host-resolver-rules` 同时将基础域和 `*.preview.localhost` 映射到 `127.0.0.1`，并关闭浏览器代理；仅添加基础域的 hosts 记录无法覆盖带凭证的子域。控制台仍使用自己的 `localhost` / IPv4 地址。

所有流程在本地和 CI 均禁用 trace，不生成或保留跟踪归档。即使关闭 DOM/网络快照，Playwright 的 console、错误与操作事件仍可能记录含 SSE `ticket`、查询令牌或预览凭证的 URL；在完整归档脱敏实现前不能安全保留 trace。失败时 `test-results/` 仅保留遮罩截图及测试运行状态；CI 只允许上传 `console-failure.png`，以 `e2e-failure-artifacts` 保存 3 天。错误报告隐藏预览地址，并脱敏 `ticket`、访问/刷新令牌、API 密钥等查询参数与 JSON 凭证字段；原始浏览器输出不转发。截图遮住输入框、文本域、预览地址区域与登录表单，但不会自动识别其他页面内容中的任意秘密。不要启用 `--trace on`、`DEBUG=pw:api`、视频或其他完整网络记录后对外分享。

**预览 URL 的子域本身就是访问凭证；预览地址、令牌、OIDC/管理员密码和 API 密钥均不得粘贴进 Git 或 PR。** 输出目录已被 Git 忽略，诊断产物仍只应在受限环境检查。英文对应指南待翻译，对外发布前补齐。
