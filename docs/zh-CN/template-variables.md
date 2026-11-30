# 模板变量

模板变量在创建源码或构建前，把公开配置写入模板。字段由文件里的 `$M{...}` 自动发现，不必手写变量清单。可选的 `forgekit.template.json` 只能补充已有字段的标签、类型、默认值与校验。

B29 PR 1 提供引擎、创建表单、配置修订、构建快照和一个“模板变量示例”。设计决策见 [ADR-0023](../adr/0023-template-variables.md)。B29 PR 2 增加[六个官方样板](template-samples.md)，通过 `sampleId` 选择；仍没有外部模板上传或文件名替换。英文指南待对外发布前补齐。

## 在控制台体验

1. 打开普通项目创建，选择 **模板变量示例**（`var-fixture`），填写合法的小写项目名称。
2. 在“公开模板配置”填写必填的 `app.message`，可修改“应用名称”、显示开关、配色和数量。`app.message` 没有补充元数据，因此使用完整路径作标签。
3. 保存项目配置，在项目的构建页面显式发起 `template:var-fixture` 构建。构建成功后通过现有的预览入口查看页面中的标题、文案与数量。保存配置本身不运行构建。
4. 项目详情的“公开模板配置”可保存新修订；随后手动重新构建。排队中的任务和已有产物继续使用原快照。

构建和预览仍需现有的数据库、OIDC 成员、队列与隔离 Worker 配置，参见 [构建控制台](build-console.md) 和 [Docker 构建 Runner](docker-build-runner.md)。新手模式复用同一个检测表单，其推荐/手选白名单仍限于五个正式模板；变量示例通过普通创建选择。

**值会写入源码、预览和构建包，不能放密码、密钥或其他凭据。** 凭据继续使用 [环境变量与密钥](environment-variables.md) 及对应平台配置流程。

## 编写专用 JSON 配置

默认专用文件名是 `template-config.json`，可位于任意目录，例如 `src/template-config.json`。只有整个未加引号的 JSON 值位置允许变量：

```text
{
  "title": $M{app.name},
  "message": $M{company.tagline}
}
```

生成后是合法 JSON。字符串使用 `JSON.stringify` 编码，因此引号、换行与 Unicode 均按数据处理。应用中导入该 JSON，再以普通 Vue 文本插值展示，例如 `{{ config.title }}`；不要用 `v-html` 展示变量值。

以下都是编写错误：

- `{"$M{app.name}": 1}`：键不能是变量。
- `{"title": "$M{app.name}"}` 或 `{"title": "欢迎 $M{app.name}"}`：不能在带引号字符串中替换。
- `{"items": [$M{app.name} text]}`：变量不能与裸文本混合。数组中的独立标量值仍遵守整个未加引号值规则。
- JSON 注释中的变量，或 markdown、Vue、JS/TS、HTML、shell 等其他文件中的未转义变量。
- 文件名或目录名中出现 `$M{`。

模板不是标准 JSON 的有效中间态；作者应通过引擎解析，不能直接用普通 JSON 解析器加载未替换文件。完成替换后会再次解析整个 JSON。引擎的 `jsonFiles` 策略可以显式登记其他 JSON 配置路径；补充清单不能放宽此规则。

## 路径、转义与自动发现

```text
segment := [a-z][A-Za-z0-9_]*
path    := segment ("." segment)+
```

路径区分大小写，至少两段。`app.name`、`api.baseUrl` 合法；`app`、`App.Name`、空白和方括号不合法。任一段不能是 `__proto__`、`constructor` 或 `prototype`；不能同时使用 `app.name` 和 `app.name.short`。

`$M{app.naem}` 是一个有效字段，会被当作必填字符串，不会自动纠错或映射成 `app.name`。每条路径只生成一个表单控件，保留所有出现位置；同一值应用到所有出现处。字段按路径首段分组，组和完整路径均按 ASCII/码点顺序排序，补充标签不改变顺序。

要输出字面量 `$M{app.name}`，使用 `$M{{app.name}}`。转义不产生字段；在 JSON 的裸值位置会生成字符串，在文本或 JSON 字符串中会生成字面文本。替换只执行一次，用户值中包含 `$M{...}` 时不再解析。

未闭合、空路径、非法路径和错误转义不会当作普通文本跳过，而是返回稳定错误码与文件、行、列。引擎没有表达式、eval、辅助函数、shell 展开、网络请求或递归展开。

## 可选补充清单

根目录的 `forgekit.template.json` 只用于丰富已检测到的路径：

```json
{
  "schemaVersion": 1,
  "variables": {
    "app.name": {
      "label": "应用名称",
      "description": "显示在页面标题中",
      "type": "string",
      "required": true,
      "default": "示例应用",
      "validation": { "maxLength": 80 }
    }
  }
}
```

未补充的字段使用完整路径作标签、`string` 类型、必填且无默认值。清单不能增加、隐藏、重分组变量或配置扫描范围；未检测到的补充键直接报错。该清单不扫描、不替换，也不写入生成的应用。

支持 `string`、有限 `number`、`boolean` 和字符串 `enum`，枚举通过 `options` 字符串数组声明。没有对象、数组或隐式转换。默认值和提交值用同一规则校验；`required: false` 必须有有效默认值，可以显式使用空字符串。必填字符串拒绝空白，`false` 和 `0` 是有效值。

`validation` 支持 `minLength`、`maxLength`（字符串），`min`、`max`、`integer`（数字）和 `format: "http-url" | "email" | "desktop-identifier" | "weapp-appid"`。HTTP URL 仅接受 HTTP(S)，拒绝内嵌账号密码。桌面标识须为至少两段以点分隔的标识，每段字母开头，可含字母、数字与中划线；小程序 AppID 允许空值，非空须为 `wx` 加 16 位十六进制字符。不支持自定义正则。业务中的导航、请求等使用位置还应自行校验 URL 等业务约束。

不支持 secret 类型、secret 声明和外部密钥引用；凭据用途的路径段（例如 `password`、`credentials`、`apiKey`）会被拒绝。名称检查不能识别所有凭据，作者和使用者都需遵循公开配置边界。

## 扫描范围与限制

扫描对象是组合与能力选择后的未替换文件映射。默认 `**/*` 包含根文件与点文件；排除优先。硬排除 `.git`、`node_modules`、`dist`、`.output`、`.nuxt`、`target`、`coverage`、`.cache`、`.vite`、`build`、`.next`、`.turbo`、`.parcel-cache` 目录，依赖锁文件、`.forgekit/assets.lock.json`、`.env` / `.env.*`、凭据/私钥文件及补充清单。

适配器调用 `scanTemplateVariables(files, policy)` 可以追加 include/exclude。glob 支持 `*`（非斜线字符）、`**`（跨目录）、`?`（一个非斜线字符），`**/` 也匹配根目录；不支持花括号或字符组。策略不声明字段。

二进制扩展名/签名、NUL 和严格 UTF-8 解码失败的字节文件被跳过并原样保留。所有路径经过相对路径校验，禁止绝对路径、反斜线、遍历和变量标记。上限为 10,000 个文件、32 MiB 未替换输入、256 个字段、10,000 处变量出现、每个字符串值 16,384 字符，以及 32 MiB 替换文本输出。描述符返回跳过文件数，不输出文件内容。

## API 与身份冲突

```text
GET /api/v1/project-templates/:templateId/variables?sampleId=&version=&features=
```

遵循现有认证。未指定样板表示基础模板，未指定版本表示当前支持版本，未指定能力使用模板默认能力；`features=` 明确表示不启用可选能力。返回规范能力、版本、fileMapDigest、schemaDigest 和有序 groups/fields，支持 ETag。模板编写错误返回失败，不能当作空表单。

目录接口 `GET /api/v1/project-templates` 和 `GET /api/v1/beginner/catalog` 返回基础模板及兼容样板的中文名称、说明与图标；`GET /api/v1/project-templates/:templateId/samples` 返回兼容样板。目录信息不代替自动检测。

创建 `POST /api/v1/projects` 可以带 `sampleId`、`templateVersion`、`templateDigest` 和扁平的 `templateVariables`：

```json
{
  "app.name": "自定义应用",
  "app.message": "示例文案",
  "display.enabled": false,
  "display.count": 0,
  "display.theme": "dark"
}
```

有变量的模板必须先获取表单身份；未知键、缺失键或值错误均拒绝。提交的版本/文件摘要不匹配返回 409，需重新加载字段并确认后提交，不会静默换用新源码。实际项目名的字段结构也会与规范 slug `forgekit-template` 的描述符比较。

```text
GET /api/v1/projects/:slug/template-configuration
PUT /api/v1/projects/:slug/template-configuration
```

GET 按项目读取权限返回 configuration/descriptor，旧项目未配置时为空。PUT 按 `project:update` 权限接收 `{ revision, templateVariables }`，保存下一修订，冲突为 409。审计只存操作者、修订和变化键，不存值副本。配置保存不会启动构建。

## CLI

先将公开值保存为普通 JSON 文件，例如 `template-values.json`，然后执行：

```sh
node packages/cli/dist/index.js create variables-demo --template var-fixture --vars-file template-values.json
```

可用 `--template-version` 固定版本；`--sample` 选择兼容的[官方样板](template-samples.md)。CLI 与 API 共用发现、校验及渲染逻辑。交互终端会询问缺失值；非交互执行失败并列出缺失路径。值从文件读取，不拼接到 shell 命令。变量文件上限 64 KiB；不要把凭据放进文件或提交到仓库。

再次生成应使用新的目标目录，不会覆盖已有源码或修改本地手工编辑的文件。控制台提供公开 JSON 与固定文件名的 CLI 交接命令。

## 版本、缓存与构建快照

fileMapDigest 是排序路径和长度分隔的未替换内容的 SHA-256，包含补充清单。templateVersion 覆盖 project-core、contracts、asset-core 及描述符生成策略的源码指纹、扫描语义与所有能力组合的规范文件映射。受支持的历史版本必须保留对应渲染器；当前只提供当前内嵌版本，不可用版本明确报冲突。

所有正式基础模板、六个样板及变量示例的能力组合都有随包保留的描述符，测试逐一重算校验。修改相关源码后先构建依赖，再执行 `node scripts/template-descriptors.mjs` 更新源码指纹和描述符，重新构建并运行 project-core 测试。测试同时检查指纹没有过期，渲染器中仅影响其他项目名的实现变化也会产生新版本。

数据库缓存只保存推导的字段描述符，不保存用户值。缓存键包含模板、样板或 null、版本、fileMapDigest、scannerVersion；能力选择通过结果摘要与规范能力校验区分。表单读取缓存缺失时使用匹配的随包描述符或同一个扫描引擎。

项目保存样板、能力、版本/摘要、公开值与配置修订；构建入队时在项目行锁内捕获独立快照。Worker 与 Android 从该任务快照渲染，不读取后续项目编辑的值。旧项目没有变量配置时保持原有行为，旧的无快照任务仍使用兼容回退路径。
