# 官方样板

B29 PR 2 提供六个可选样板。样板在五个基础模板上组合页面与配置；`sampleId` 选择样板，基础模板 ID、`ProjectTemplateId` 和 `template:<基础模板 ID>` 构建来源保持不变。`var-fixture` 仍是变量引擎的演示夹具，不计入六个官方样板。

**所有变量都是公开配置，会进入源码、构建包和页面。不要填写密码、密钥、上传凭证或其他秘密值。** 平台凭证继续通过既有的平台配置流程管理。

英文翻译：待补齐，公开发布前完成对应版本。

## 选择样板

普通创建：在“基础配置”选择基础模板，再在“官方样板（可选）”选择样板卡片。下一步显示自动检测的“公开模板配置”。新手模式先推荐基础模板，在“确认或调整推荐”选择兼容样板，再填写同一配置表单。卡片提供中文名称、简介和字符图标；默认选“基础模板”，无需选择样板也可创建项目。

切换样板或能力会重新获取描述符并重置字段值；字段集合改变时须点击“确认变量字段”。H5 活动专题显示四个以完整路径命名的必填输入框，初始为空。零变量基础模板不显示额外输入控件。

| sampleId | 控制台名称 | 基础模板 | 页面与功能 |
|---|---|---|---|
| `company-site` | 企业服务官网 | `nuxt-site` | 服务、公司简介、邮件联系，Nuxt 静态生成与站点地图 |
| `operations-dashboard` | 运营管理后台 | `vue-admin` | 订单、用户、指标、会话设置及可配置 JSON 导出 |
| `editorial-blog` | 独立编辑博客 | `nuxt-site` | 真实 Markdown 文章、标签筛选、分页、作者介绍及文章结构化数据 |
| `mini-program-storefront` | 小程序商品橱窗 | `uniapp` | 精选、商品搜索、详情、购物车和个人页，H5 与小程序构建 |
| `h5-event` | H5 活动专题 | `vue-web` | 活动亮点、当地时间日程、模拟报名表单及安全的报名链接；零补充清单验收样板 |
| `desktop-utility` | 桌面文字工具 | `tauri-desktop` | 离线字符数、空白分词数与行数统计，主题、字号偏好 |

## 外观与语言

在外观面板中切换浅色、深色、跟随系统、十套配色以及简约、色彩和背景图。布局、表面、圆角、字号、宽度、密度、动效与中英文即时生效。站点和单页应用用浏览器本地存储，橱窗用 uni 存储。已有偏好优先于配置初值。自定义品牌、活动简介与接口数据保留原文。

企业官网、独立编辑博客、运营后台、桌面工具和 H5 活动页的横向顶栏高 62px，滚动时保持可见。官网的新闻、案例和博客详情与独立编辑博客的文章使用完整页面宽度。宽屏右栏展示目录、文章信息或案例引文，窄屏改为单列，独立编辑博客可展开目录。阅读器默认使用宽版，窄版、标准、宽版分别占正文栏的 76%、88%、100%，切换时目录位置不变，已有阅读偏好继续生效。

- 浏览器支持预设壁纸、本地图片、图片链接、模糊、蒙层、玻璃感和取色。外链会向图片服务器发出请求，跨域取色需要服务器允许读取。存储空间不足或被禁用时，页面提示偏好可能无法保存。
- Tauri 原生窗口仅支持同源预设和本地图片，保留基础模板 CSP。微信小程序提供四套内置背景，橱窗 H5 另支持上传和 HTTPS 链接。橱窗布局选项对应双列、列表和大图。
- 单页应用的外观入口位于 `src/components/AppearanceButton.vue`，状态与系统模式监听位于 `src/composables/useAppearance.ts`。橱窗使用 `src/appearance.ts`、`StoreShell.vue` 和 `Preferences.vue`，H5 专有能力通过条件编译隔离。

## 变量与默认值

除 H5 外，样板都提供根目录 `forgekit.template.json`，仅补充文件中已检测到的字段。补充清单在生成时移除。路径是提交键，中文标签只影响展示。

| 样板 | 路径 / 标签 | 默认值与校验 |
|---|---|---|
| 企业服务官网 | `app.name` / 应用名称 | 远山工作室；最多 80 字符 |
| | `site.url` / 站点地址 | `https://example.com`；HTTP(S) URL |
| | `company.tagline` / 公司标语 | 让好想法成为可靠的产品；可选且有默认值 |
| | `contact.email` / 联系邮箱 | `hello@example.com`；邮箱格式 |
| 运营管理后台 | `app.name` / 应用名称 | 运营工作台 |
| | `api.baseUrl` / 接口地址 | `https://api.example.com`；HTTP(S) URL |
| | `api.mode` / 接口模式 | `mock`；`mock` / `live` 枚举 |
| | `table.pageSize` / 每页条数 | 20；1–100 整数 |
| | `features.export` / 允许导出 | `false`；布尔值 |
| 独立编辑博客 | `app.name` / 博客名称 | 山间编辑部 |
| | `site.url` / 站点地址 | `https://example.com`；HTTP(S) URL |
| | `author.name` / 作者名称 | 编辑团队 |
| | `blog.pageSize` / 每页文章数 | 10；1–100 整数 |
| 小程序商品橱窗 | `app.name` / 应用名称 | 日常好物 |
| | `api.mode` / 接口模式 | `mock`；`mock` / `live` 枚举 |
| | `api.baseUrl` / 接口地址 | `https://api.example.com`；HTTP(S) URL |
| | `shop.currency` / 商店币种 | `CNY`；`CNY` / `USD` 枚举，仅决定货币符号，不执行汇率换算 |
| | `weapp.appId` / 微信小程序 AppID | 可选，默认空字符串；非空时须为 `wx` 加 16 位十六进制字符 |
| H5 活动专题 | `app.name`、`event.startsAt`、`registration.url`、`event.description` | **没有补充清单**；标签等于路径，全部为必填字符串，无默认值 |
| 桌面文字工具 | `app.name` / 应用名称 | 文字工坊 |
| | `desktop.identifier` / 应用标识 | `com.example.textutility`；至少两段，以点分隔，每段字母开头，可含字母、数字、中划线，最多 200 字符 |
| | `appearance.theme` / 外观主题 | `system`；`system` / `light` / `dark` 枚举 |
| | `editor.fontSize` / 编辑字号 | 14；10–32 整数 |

所有必填字符串拒绝纯空白。URL 校验拒绝内嵌账号密码。AppID 是公开标识，并非上传密钥；没有真实 AppID 时保持默认空值，仅用于演示构建，正式上传须配置真实平台项目。

## 行为与集成边界

- 企业官网的联系入口打开邮件客户端，没有表单接收后端；公司介绍为可替换的演示内容。
- 博客沿用 Nuxt 基础模板的 `marked` 与 frontmatter 管道，文章位于 `content/blog/`，仅接受可信的仓库内容。列表按 `blog.pageSize` 分页；标签改变回到第一页。
- 后台 `mock` 模式直接进入访客概览，刷新页面后重置。按金额排列的柱状图可跳转到对应订单，订单页按编号、客户和状态筛选，开启导出后可下载筛选结果。`live` 模式通过 `src/api/operations.ts` 请求 `GET <api.baseUrl>/operations`，预期 `{ orders: [{ id, customer, amount, status }], users: [{ id, name, email }] }`；校验响应并显示加载、失败和重试状态。它不提供真实身份认证或权限控制；接入业务服务时替换此能力适配器。
- 橱窗用自定义导航在精选、商品、购物车与我的四个页面间切换，详情页独立入栈。在 `src/shop.ts` 选择 mock/live；live 请求 `GET <api.baseUrl>/products`，预期 `[{ id, name, description, price }]` 并校验字段。商品 ID 仅接受小写字母、数字、中划线。购物车只留在运行会话，不执行支付、结算、账号认证；微信真机请求域名须按平台规则配置。
- H5 使用含时区的 ISO 时间，例如 `2030-05-20T14:00:00+08:00`。应用独立检查时间和 URL；无效时间显示“活动时间待确认”，无效或非 HTTP(S) 链接显示“报名链接暂不可用”。模拟报名校验姓名和电子邮箱，成功后清空输入，不提交个人数据。
- 桌面工具的示例与个人文稿独立编辑，正文只保留在当前窗口，外观与编辑字号在本机保存。字符按 Unicode 码点计数，空白分词按连续空白切分，行数包含空行。未增加文件访问、更新器或 IPC 权限。平台构建与冒烟仅验证前端 `dist`；原生安装包继续走基础模板的桌面工作流。

## JSON 输出边界

变量只出现在专用 JSON 的整个未加引号值位置，由既有引擎以 `JSON.stringify` 替换。应用源码只导入生成后的 JSON，不在 Vue、JS、HTML、Markdown 或 shell 中插入变量。

通用配置分别位于 `app/template-config.json`（Nuxt）或 `src/template-config.json`（其他样板）。橱窗还使用明确登记的 `src/manifest.json` 和 `src/pages.json`；桌面工具还使用 `src-tauri/tauri.conf.json`，重复出现的名称与标识共享同一字段。处理策略在样板注册代码中指定，补充清单不能扩大处理范围。

## CLI 与验证

`node packages/cli/dist/index.js templates` 列出每个基础模板及其样板。使用对应基础模板和稳定 sampleId：

```sh
node packages/cli/dist/index.js create company-demo --template nuxt-site --sample company-site
node packages/cli/dist/index.js create ops-demo --template vue-admin --sample operations-dashboard
node packages/cli/dist/index.js create journal-demo --template nuxt-site --sample editorial-blog
node packages/cli/dist/index.js create shop-demo --template uniapp --sample mini-program-storefront
node packages/cli/dist/index.js create event-demo --template vue-web --sample h5-event --vars-file event-values.json
node packages/cli/dist/index.js create text-demo --template tauri-desktop --sample desktop-utility
```

H5 的 `event-values.json` 必须提供四项值：

```json
{
  "app.name": "周末创意分享",
  "event.startsAt": "2030-05-20T14:00:00+08:00",
  "registration.url": "https://example.com/register",
  "event.description": "一起交流设计与工程实践"
}
```

其余样板可使用默认值，也可用 `--vars-file` 覆盖。生成到新的目标目录，避免覆盖手工修改。控制台提供带样板、版本参数的 CLI 命令及公开值 JSON。保存配置后须显式重新构建；已有任务与产物保留原快照。

构建依赖后执行完整冒烟，保留所有基础模板检查并构建六个样板：

```sh
corepack pnpm --filter @forgekit/cli... build
FORGEKIT_TEMPLATE_SMOKE=1 corepack pnpm --filter @forgekit/cli exec vitest run test/templates.test.ts
```

非默认测试配置位于 `scripts/fixtures/template-samples.json`；H5 值来自该夹具。冒烟验证实际静态产物中的替换文案、Markdown HTML、站点地图及小程序输出。新增或修改样板后运行 `node scripts/template-descriptors.mjs`、重新构建 project-core，并执行核心及控制台测试，确保全部 26 个基础/样板能力组合的指纹与描述符一致。

参见：[模板变量](template-variables.md)、[项目模板](project-templates.md)、[新手模式](beginner-mode.md)。
