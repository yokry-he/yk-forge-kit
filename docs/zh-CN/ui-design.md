# YKForgeKit UI / UX 设计规范

设计参考：[SiteForge](https://github.com/yokry-he/yk-site-generator)。YKForgeKit 为独立产品，仅继承视觉语言与有价值的交互模式。控制台当前实现以 yokry 确认的 UI Taste Profile 与 5D Theme & i18n 架构为准。

## 已交付的控制台视觉系统

- 默认浅色模式，默认配色为曜石紫（`#6941FF` 主色、`#22D3EE` 强调色、冷中性色、`10px` 圆角）。
- 动效默认 Apple Spring：`cubic-bezier(0.22, 1, 0.36, 1)`，基准时长 `260ms`；系统 `prefers-reduced-motion` 与外观抽屉中的减弱动效都会关闭位移与倾斜。
- 5D 外观维度写入 `<html>`：`data-mode`（light / dark / system）、`data-palette`（10 套浅色空气感配色）、`data-layout`（sidebar / topnav / rail）、`data-width`、`data-radius`（sharp / balanced / soft）、`data-density`、`data-surface`、`data-motion`、`data-font-scale`。
- 氛围风格写入 `data-visual-style`：默认 `vibrant`（色彩，主色 + 副色双色搭配与顶部光晕），另有 `minimal`（简约中性画布与多彩语义徽章）和 `wallpaper`（背景图，全局雾化或顶部画卷，可上传配图并按配图取色）。
- 字号通过根节点 `html` 百分比与 `rem` 缩放，不使用 `body { zoom }`，侧栏高度保持 `100dvh`。
- 语义 CSS 变量桥接到 Element Plus（`--el-color-primary`、`--el-bg-color`、`--el-text-color-*`、`--el-border-color*`、`--el-border-radius-*` 等），浅色与深色共用一套视觉系统。
- 外观与语言抽屉、页头语言切换和 `⌘K` / `Ctrl+K` 命令面板可即时切换主题与 `zh-CN` / `en` / `ja`，选择写入 `localStorage`，并同步 `document.documentElement.lang`。默认语言仍为 `zh-CN`。
- 控制台保留项目、创建、资产、账户及项目功能路由；既有 `data-testid` 与中文默认文案继续作为端到端测试锚点。

## 交互基准

- 概览指标卡：光标聚光、轻微 3D 倾斜、`tabular-nums` 计数动画、可展开明细。
- 主筛选条：弹簧滑动胶囊标签。
- 可展开列表：`grid-template-rows` 抽屉式展开。
- 对话框与抽屉：Apple Spring 进入，可聚焦控件具备 `focus-visible` 环。
- 通知：叠层 toast，与控制台操作反馈共用。

## 设计原则

- 使用语义化 Design Tokens，不在业务组件中大面积硬编码品牌色。
- 优先清晰的信息层级、操作反馈、响应式布局、键盘导航和可访问性。
- 组件状态至少覆盖默认、悬停、焦点、禁用、加载、错误和空状态。
- 复杂功能优先渐进披露，不以巨型弹窗承载所有流程。
- 深色及浅色主题都必须验证文本、图标和交互状态的对比度。
- 公共 UI 组件归 `yk-forge-ui`；业务组件留在当前业务模块。
- 不强制完全复制 SiteForge 的实现或组件代码；视觉一致性不等于技术耦合。
