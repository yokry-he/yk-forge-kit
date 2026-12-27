import { spaAppearance } from './spa-appearance.js';

export const files: Record<string, string> = {
  ...spaAppearance('desktop'),
  "src/template-config.json": "{\n  \"name\": $M{app.name},\n  \"identifier\": $M{desktop.identifier},\n  \"theme\": $M{appearance.theme},\n  \"fontSize\": $M{editor.fontSize}\n}\n",
  "forgekit.template.json": "{\n  \"schemaVersion\": 1,\n  \"variables\": {\n    \"app.name\": {\n      \"label\": \"应用名称\",\n      \"default\": \"文字工坊\"\n    },\n    \"desktop.identifier\": {\n      \"label\": \"应用标识\",\n      \"default\": \"com.example.textutility\",\n      \"validation\": {\n        \"format\": \"desktop-identifier\",\n        \"maxLength\": 200\n      }\n    },\n    \"appearance.theme\": {\n      \"label\": \"外观主题\",\n      \"default\": \"system\",\n      \"type\": \"enum\",\n      \"options\": [\n        \"system\",\n        \"light\",\n        \"dark\"\n      ]\n    },\n    \"editor.fontSize\": {\n      \"label\": \"编辑字号\",\n      \"default\": 14,\n      \"type\": \"number\",\n      \"validation\": {\n        \"integer\": true,\n        \"min\": 10,\n        \"max\": 32\n      }\n    }\n  }\n}",
  'README.md': `# 效率工作台

使用 pnpm install 和 pnpm dev 预览，pnpm build 检查类型并构建。原生窗口运行 pnpm tauri dev，需要 Rust 和平台依赖。

src/App.vue 负责视图切换和命令面板（⌘K / Ctrl+K），⌘Enter 或 Ctrl+Enter 运行批次。src/workbench/ 下的规则模块生成预览，队列按快照处理内存中的文件，输出模块负责下载。首次添加文件会替换示例批次。查找与替换作用于扩展名前的部分，文本转换按 UTF-8 读取。重名检查忽略大小写，覆盖保留最后一份。点击完成后的文件名可单独下载，ZIP 包内使用指定目录，原文件不变。建议分批处理大文件，打包限 ZIP32。重试仅处理失败项，历史记录使用当前队列重跑。

点击“处理规则”可收起或展开面板，已设置的规则继续生效。队列总进度按各文件进度的算术平均值显示，包含失败及跳过项，完成后请查看结果统计。下载反馈表示已发起下载，实际保存位置和状态由系统决定。系统或外观设置开启减弱动效时，切换与操作反馈立即生效。

src/components/ 中各工具独立维护输入，正则测试使用本地 Worker。文本统计按 Unicode 码点计数，分词按空白切分，阅读时间按每分钟 300 个非空白字符估算。文件及正文关闭窗口后清除，预设、最近 100 次执行的规则与统计、外观偏好使用 localStorage。请勿在规则中保存敏感内容。src/template-config.json 为公开配置。保留原生权限和 CSP。
`,
  'src/statistics.ts': String.raw`// 以码点为单位，与 Array.from(text).length 一致，避免将代理对统计两次。
export function statistics(text: string) {
  let characters = 0, han = 0, letters = 0, digits = 0, spaces = 0
  for (const c of text) {
    characters++
    if (/\p{Script=Han}/u.test(c)) han++
    else if (/[a-z]/i.test(c)) letters++
    else if (/\d/.test(c)) digits++
    else if (/\s/u.test(c)) spaces++
  }
  return {
    characters, han, letters, digits, spaces,
    other: characters - han - letters - digits - spaces,
    lines: text ? text.split(/\r?\n/).length : 0,
    words: text.trim() ? text.trim().split(/\s+/u).length : 0,
    minutes: Math.ceil((characters - spaces) / 300)
  }
}
`,
  'src/App.vue': String.raw`<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import config from './template-config.json'
import { useAppearance, useAppearanceRuntime } from './composables/useAppearance'
import { useBatch } from './workbench/batch'
import AppearanceButton from './components/AppearanceButton.vue'
import ToolIcon from './components/ToolIcon.vue'
import BatchView from './components/BatchView.vue'
import LibraryView from './components/LibraryView.vue'
import JsonTool from './components/JsonTool.vue'
import RegexTool from './components/RegexTool.vue'
import TimeTool from './components/TimeTool.vue'
import DiffTool from './components/DiffTool.vue'
import StatsTool from './components/StatsTool.vue'

useAppearanceRuntime()
const { tr, state, en } = useAppearance()
const brand = computed(() => config.name === '文字工坊' ? tr('效率工作台', 'Workbench') : config.name)
const batch = useBatch()
const labels = computed(() => ({
  batch: tr('批量处理', 'Batch processing'), presets: tr('我的预设', 'Presets'), history: tr('执行历史', 'Run history'),
  json: tr('JSON 格式化', 'JSON formatter'), regex: tr('正则测试', 'Regex tester'),
  time: tr('时间戳与编码', 'Time & encoding'), diff: tr('文本对比', 'Text diff'), stats: tr('文本统计', 'Text statistics'),
}))
type View = keyof typeof labels.value
const view = ref<View>('batch')
const groups = computed(() => [
  { title: tr('工作区', 'Workspace'), ids: ['batch', 'presets', 'history'] },
  { title: tr('开发工具', 'Developer tools'), ids: ['json', 'regex', 'time', 'diff', 'stats'] },
] as const)
const tools = { json: JsonTool, regex: RegexTool, time: TimeTool, diff: DiffTool, stats: StatsTool }
const tool = computed(() => view.value in tools ? tools[view.value as keyof typeof tools] : null)
watchEffect(() => { document.title = labels.value[view.value] + ' · ' + brand.value })
const scrolled = ref(false)
function onScroll() { scrolled.value = window.scrollY > 480 }
function go(id: View) {
  view.value = id
  window.scrollTo(0, 0)
  nextTick(() => document.querySelector('.nav-item[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
}

const dialog = ref<HTMLDialogElement>()
const query = ref('')
const cursor = ref(0)
const title = computed(() => tr('命令面板', 'Command palette'))
const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
function open() {
  query.value = ''
  cursor.value = 0
  dialog.value?.showModal()
  dialog.value?.querySelector('input')?.focus()
}
function start() {
  go('batch')
  if (batch.paused) batch.paused = false
  else void batch.run()
}
type Command = { group: string; label: string; action: () => void; hint?: string; disabled?: boolean }
const commands = computed(() => {
  const group = tr('批量操作', 'Batch actions')
  const settings = tr('偏好设置', 'Preferences')
  const list: Command[] = groups.value.flatMap(g => g.ids.map(id => ({
    group: g.title, label: labels.value[id], action: () => go(id),
  })))
  list.push(
    { group, label: batch.paused ? tr('继续处理', 'Resume batch') : tr('运行批次', 'Run batch'), hint: modifier + 'Enter', action: start, disabled: !batch.canRun && !batch.paused },
    { group, label: tr('暂停处理', 'Pause batch'), disabled: !batch.active || batch.paused, action: () => { batch.paused = true } },
    { group, label: tr('添加示例批次', 'Add sample batch'), disabled: batch.busy, action: () => { go('batch'); void batch.example() } },
    { group: settings, label: tr('切换浅色 / 深色', 'Toggle light / dark mode'), action: () => { state.value.mode = document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark' } },
    { group: settings, label: tr('切换语言 · English', 'Toggle language · 中文'), action: () => { state.value.lang = en.value ? 'zh-CN' : 'en' } },
  )
  for (const p of batch.presets) list.push({
    group: tr('应用预设', 'Apply preset'), label: p.name, disabled: batch.busy,
    action: () => { batch.apply(p); go('batch') },
  })
  const search = query.value.toLowerCase().replace(/\s/g, '')
  return list.filter(c => {
    const text = (c.label + ' ' + c.group).toLowerCase()
    let i = 0
    for (const char of search) {
      i = text.indexOf(char, i)
      if (i === -1) return false
      i++
    }
    return true
  })
})
watch(query, () => {
  cursor.value = 0
  dialog.value?.querySelector('.command-list')?.scrollTo(0, 0)
})
function move(step: number) {
  const count = commands.value.length
  if (!count) return
  cursor.value = (cursor.value + step + count) % count
  nextTick(() => document.getElementById('cmd-' + cursor.value)?.scrollIntoView({ block: 'nearest' }))
}
function choose(index: number) {
  const command = commands.value[index]
  if (!command || command.disabled) return
  dialog.value?.close()
  command.action()
}
function shortcut(e: KeyboardEvent) {
  if (e.isComposing || e.repeat || !(e.metaKey || e.ctrlKey) || document.querySelector('.drawer[open]')) return
  if (e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (dialog.value?.open) dialog.value.close()
    else open()
  } else if (e.key === 'Enter') {
    // 组合键优先执行批次，普通 Enter 仍由下拉菜单或命令面板处理。
    e.stopPropagation()
    e.preventDefault()
    dialog.value?.close()
    start()
  }
}
onMounted(() => {
  window.addEventListener('keydown', shortcut, true)
  window.addEventListener('scroll', onScroll)
  void batch.example()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', shortcut, true)
  window.removeEventListener('scroll', onScroll)
})
</script>

<template>
  <header class="titlebar">
    <div class="desk-width bar">
      <span class="logo"><ToolIcon name="batch"/></span>
      <strong class="brand-name">{{ brand }}</strong>
      <span class="offline"><ToolIcon name="lock"/>{{ tr('本地处理', 'On device') }}</span>
      <button class="launcher" :aria-label="title" aria-haspopup="dialog" aria-keyshortcuts="Meta+k Control+k" @click="open">
        <ToolIcon name="search"/><span class="launch-label">{{ title }}</span><kbd>⌘K</kbd>
      </button>
      <AppearanceButton/>
    </div>
  </header>
  <div class="desk-width workspace">
    <nav class="nav" :aria-label="tr('工具导航', 'Tools')">
      <section v-for="g in groups" :key="g.title" class="nav-group">
        <h2 class="eyebrow">{{ g.title }}</h2>
        <button v-for="id in g.ids" :key="id" class="nav-item" :aria-current="id === view ? 'page' : undefined" @click="go(id)">
          <ToolIcon :name="id"/>{{ labels[id] }}
          <span v-if="id === 'batch' && batch.files.length" class="count">{{ batch.files.length }}</span>
        </button>
      </section>
    </nav>
    <main class="main stack">
      <div class="row heading">
        <h1 class="page-title">{{ labels[view] }}</h1>
        <button v-if="view !== 'batch' && batch.active" class="link" @click="go('batch')">{{ batch.paused ? tr('批次已暂停', 'Batch paused') : tr('正在处理', 'Processing') }} ›</button>
        <div v-if="view === 'batch'" class="row">
          <button class="btn btn-secondary" @click="go('presets')"><ToolIcon name="presets"/>{{ tr('保存预设', 'Save preset') }}</button>
          <button class="btn btn-primary" :disabled="!batch.active && !batch.canRun" @click="batch.active ? batch.paused = !batch.paused : batch.run()">
            <ToolIcon :name="batch.active && !batch.paused ? 'pause' : 'run'"/>
            {{ batch.paused ? tr('继续', 'Resume') : batch.active ? tr('暂停', 'Pause') : tr('运行批次', 'Run batch') }}
            <kbd v-if="!batch.active" class="run-hint">{{ modifier }}↵</kbd>
          </button>
        </div>
      </div>
      <p v-if="batch.storageError" class="error" role="alert">{{ tr('本地存储不可用或记录损坏，请导出预设备份。', 'Storage unavailable or damaged. Export your presets for backup.') }}</p>
      <BatchView v-if="view === 'batch'" :batch="batch"/>
      <LibraryView v-else-if="view === 'presets' || view === 'history'" :batch="batch" :history="view === 'history'" @back="go('batch')"/>
      <KeepAlive><component :is="tool" v-if="tool" :key="view"/></KeepAlive>
    </main>
  </div>
  <button v-if="scrolled" class="icon-btn to-top" :aria-label="tr('回到顶部', 'Back to top')" @click="go(view)">↑</button>
  <dialog ref="dialog" class="palette" :aria-label="title" @click.self="dialog?.close()">
    <div class="palette-search">
      <ToolIcon name="search"/>
      <input v-model="query" autofocus class="query" :placeholder="tr('搜索工具、命令或预设…', 'Search commands…')" :aria-label="title"
        role="combobox" aria-haspopup="listbox" aria-expanded="true" aria-controls="commands" :aria-activedescendant="commands.length ? 'cmd-' + cursor : undefined"
        @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.exact.prevent="!$event.isComposing && choose(cursor)"/>
      <button class="link" @click="dialog?.close()">Esc</button>
    </div>
    <div id="commands" role="listbox" class="command-list">
      <template v-for="(c, i) in commands" :key="i">
        <div v-if="commands[i - 1]?.group !== c.group" class="eyebrow">{{ c.group }}</div>
        <button :id="'cmd-' + i" class="command" role="option" :aria-selected="i === cursor" :disabled="c.disabled" tabindex="-1"
          @pointermove="cursor = i" @mousedown.prevent @click="choose(i)">
          {{ c.label }}<kbd v-if="c.hint">{{ c.hint }}</kbd>
        </button>
      </template>
      <div v-if="!commands.length" class="empty">{{ tr('没有匹配的命令', 'No matching commands') }}</div>
    </div>
    <div class="palette-foot">↑ ↓ {{ tr('选择', 'Navigate') }}　↵ {{ tr('执行', 'Run') }}　Esc {{ tr('关闭', 'Close') }}</div>
  </dialog>
</template>
`,
  'src/components/BatchView.vue': String.raw`<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import type { Batch } from '../workbench/batch'
import { defaults, splitName } from '../workbench/rules'
import { download, size } from '../workbench/output'
import FeedbackAction from './FeedbackAction.vue'
import ToolIcon from './ToolIcon.vue'
import YkSelect from './YkSelect.vue'

const { batch: b } = defineProps<{ batch: Batch }>()
const { tr } = useAppearance()
const r = computed(() => b.rules)
const picker = ref<HTMLInputElement>()
const drag = ref(false)
const rulesOpen = ref(true)
const progress = computed(() => {
  const rows = b.rows
  return rows.length ? rows.reduce((sum, task) => sum + task.progress, 0) / rows.length : 0
})
const complete = computed(() => !!b.last && !b.dirty && !b.busy)
// 仅在当前视图处理完成时短暂强调，返回队列不重播。
const pulsing = ref(false)
watch(complete, (done, _, cleanup) => {
  pulsing.value = done
  if (!done) return
  const timer = window.setTimeout(() => { pulsing.value = false }, 550)
  cleanup(() => clearTimeout(timer))
})
const downloading = computed(() => tr('已开始下载', 'Download started'))
watch(() => b.busy, busy => { if (busy) drag.value = false })
const custom = ref(!['Output', 'Archive', 'Export'].includes(r.value.folder))
watch(r, value => { custom.value = !['Output', 'Archive', 'Export'].includes(value.folder) })
const folder = computed({
  get: () => custom.value ? 'custom' : r.value.folder,
  set: value => {
    custom.value = value === 'custom'
    if (!custom.value) r.value.folder = value
  },
})
const types = computed(() => ({
  waiting: tr('等待中', 'Queued'), running: b.paused ? tr('已暂停', 'Paused') : tr('处理中', 'Running'),
  success: tr('已完成', 'Done'), failed: tr('失败', 'Failed'), skipped: tr('已跳过', 'Skipped'),
}))
const bytes = computed(() => size(b.files.reduce((n, file) => n + file.size, 0)))
function pick() {
  if (!picker.value?.files) return
  b.add([...picker.value.files])
  picker.value.value = ''
}
function dragOver(event: DragEvent) {
  const types = event.dataTransfer?.types
  drag.value = !b.busy && (!types?.length || types.includes('Files'))
}
function dragLeave(event: DragEvent) {
  // 在图标、文字和按钮之间移动时仍位于同一个投放区域。
  if (event.relatedTarget instanceof Node && (event.currentTarget as HTMLElement).contains(event.relatedTarget)) return
  drag.value = false
}
function drop(event: DragEvent) {
  drag.value = false
  if (event.dataTransfer) b.add([...event.dataTransfer.files])
}
function extension(file: File) { return splitName(file.name).ext.slice(1).toUpperCase() || '—' }
</script>

<template>
  <div class="batch-grid">
    <div class="stack queue">
      <section class="file-drop row" :class="{ dragging: drag }" :aria-disabled="b.busy"
        @dragenter.prevent="dragOver" @dragover.prevent="dragOver" @dragleave="dragLeave" @drop.prevent="drop">
        <svg class="folder-art" viewBox="0 0 116 96" aria-hidden="true">
          <path fill="var(--brand)" d="M8 23Q8 15 16 15H43L54 25H98Q106 25 106 33V78Q106 84 98 84H16Q8 84 8 76Z"/>
          <g transform="rotate(-12 58 44)"><rect x="26" y="9" width="48" height="58" rx="5" fill="var(--yk-accent)"/></g>
          <g transform="rotate(9 65 42)"><rect x="42" y="6" width="49" height="60" rx="5" fill="#fff" stroke="var(--line)"/>
            <path d="M51 17H77M51 24H68" stroke="var(--yk-primary)" opacity=".48" stroke-width="3" stroke-linecap="round"/></g>
          <path fill="var(--yk-primary)" d="M7 44Q5 36 14 36H104Q112 36 110 45L104 79Q103 85 96 85H20Q13 85 12 78Z"/>
          <path d="M58 72V50M49 59L58 50L67 59" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
        </svg>
        <div class="drop-copy">
          <h2 class="section-title">{{ tr('拖放文件到这里', 'Drop files here') }}</h2>
          <p class="hint">{{ b.demo ? tr('添加本地文件将替换示例批次', 'Adding local files replaces the sample batch') : tr('支持多选，原文件不会被修改', 'Select multiple files. Originals stay intact.') }}</p>
          <div class="row">
            <input ref="picker" type="file" multiple hidden @change="pick"/>
            <button class="btn btn-secondary" :disabled="b.busy" @click="picker?.click()"><ToolIcon name="plus"/>{{ tr('添加文件', 'Add files') }}</button>
            <button class="link" :disabled="b.busy" @click="b.example">{{ tr('添加示例批次', 'Add sample batch') }}</button>
          </div>
        </div>
      </section>
      <div v-if="b.loadError" class="error" role="alert">{{ tr('无法创建示例，请重新添加。', 'Could not create samples. Try again.') }}</div>
      <section class="sheet">
        <div class="row section-bar">
          <h2 class="section-title"><ToolIcon name="list"/>{{ tr('处理队列', 'File queue') }}</h2>
          <span class="hint">{{ b.files.length }} {{ tr('项', 'files') }} · {{ bytes }}</span>
          <span v-if="b.demo" class="tag">{{ tr('示例', 'Sample') }}</span>
          <button v-if="b.failed" class="link" :disabled="!b.canRun" @click="b.run(true)">{{ tr('重试失败项', 'Retry failed') }} ({{ b.failed }})</button>
          <button class="link subdued push" :disabled="b.busy || !b.files.length" @click="b.clear">{{ tr('清空队列', 'Clear queue') }}</button>
        </div>
        <div v-if="b.files.length" class="batch-progress row" :class="{ 'is-complete': complete, pulsing }">
          <div class="track" role="progressbar" :aria-label="tr('批次进度', 'Batch progress')" :aria-valuenow="Math.floor(progress)">
            <div class="fill" :style="{ transform: 'scaleX(' + progress / 100 + ')' }"/>
          </div>
          <span class="progress-value"><span v-if="complete" aria-hidden="true">✓ </span>{{ Math.floor(progress) }}%</span>
        </div>
        <div v-if="!b.files.length" class="empty">{{ b.loading ? tr('加载中…', 'Loading…') : tr('添加文件后可预览新名称', 'Add files to preview their new names') }}</div>
        <div v-else class="scroll-table" tabindex="0" :aria-label="tr('文件预览', 'File preview')">
          <table class="files">
            <thead><tr>
              <th class="cell">{{ tr('原文件名', 'Original') }}</th>
              <th class="cell">{{ tr('新文件名', 'New name') }}</th>
              <th class="cell">{{ tr('大小', 'Size') }}</th>
              <th class="cell">{{ tr('类型', 'Type') }}</th>
              <th class="cell">{{ tr('状态', 'Status') }}</th>
            </tr></thead>
            <tbody>
              <tr class="file-row" v-for="t in b.rows" :key="t.index" :class="{ conflict: t.conflict }">
                <td class="cell">
                  <div class="filename"><span class="file-mark" :data-type="extension(t.file)"><ToolIcon :name="t.file.type.startsWith('image/') ? 'image' : 'file'"/></span>{{ t.file.name }}</div>
                </td>
                <td class="cell target"><span class="sr">{{ tr('新文件名', 'New name') }}</span>
                  <span v-if="b.matching">…</span>
                  <span v-else-if="b.error">—</span>
                  <FeedbackAction v-else-if="t.output && t.status === 'success'" class="link filename"
                    :title="tr('下载处理结果', 'Download output')" :action="() => download(t.name, t.output!)"
                    :done="downloading" :failure="tr('下载失败', 'Download failed')">
                    {{ t.name }}<ToolIcon name="download"/>
                  </FeedbackAction>
                  <span v-else>{{ t.name || '—' }}</span>
                  <div v-if="t.status === 'failed' && !t.invalid" class="error">{{ tr('读取失败，请重新添加文件', 'Read failed. Add the file again.') }}</div>
                  <div v-else-if="t.invalid" class="error">{{ tr('文件名无效', 'Invalid name') }}</div>
                  <div v-else-if="t.conflict" class="warning">{{ t.skip ? tr('重名 · 跳过', 'Conflict · skip') : tr('重名', 'Conflict') }}</div>
                </td>
                <td class="cell meta">{{ size(t.file.size) }}</td>
                <td class="cell meta">{{ extension(t.file) }}</td>
                <td class="cell" :data-status="t.status">
                  <span class="status">{{ types[t.status] }}</span>
                  <div class="track" role="progressbar" :aria-label="t.file.name" :aria-valuenow="t.progress"><div class="fill" :style="{ transform: 'scaleX(' + t.progress / 100 + ')' }"/></div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="b.active" class="section-bar hint" role="status">{{ b.paused ? tr('已暂停', 'Paused') : tr('处理中', 'Processing') }} · {{ b.rows.filter(t => t.progress === 100).length }} / {{ b.rows.length }}</div>
        <div v-if="b.last && !b.busy" class="stack section-bar">
          <strong role="status">{{ b.dirty ? tr('上次结果', 'Previous result') : tr('处理完成', 'Completed') }} · {{ tr('成功', 'Success') }} {{ b.last.success }} · {{ types.failed }} {{ b.last.failed }} · {{ tr('跳过', 'Skipped') }} {{ b.last.skipped }} · {{ (b.last.duration / 1000).toFixed(2) }} s</strong>
          <div class="row">
            <FeedbackAction class="btn btn-primary" :disabled="!b.outputs.length || b.packing" :action="b.zip"
              :done="downloading" :failure="tr('打包失败', 'Archive failed')">
              <ToolIcon name="download"/>{{ b.packing ? tr('打包中…', 'Packing…') : tr('下载结果 ZIP', 'Download ZIP') }}
            </FeedbackAction>
            <div class="row manifest-actions">
              <span class="hint">{{ tr('导出清单', 'Manifest') }}</span>
              <FeedbackAction class="link" :action="() => b.manifest(false)" :done="tr('已导出 JSON', 'JSON exported')">JSON</FeedbackAction>
              <FeedbackAction class="link" :action="() => b.manifest(true)" :done="tr('已导出 CSV', 'CSV exported')">CSV</FeedbackAction>
            </div>
          </div>
          <span v-if="b.packError" class="error">{{ tr('打包失败，请检查文件可读性或逐个下载。', 'Archive failed. Check file access or download individually.') }}</span>
        </div>
      </section>
    </div>

    <section class="sheet inspector">
      <div class="row section-bar">
        <h2 class="section-title">
          <button class="rules-toggle" :aria-expanded="rulesOpen" aria-controls="processing-rules" @click="rulesOpen = !rulesOpen">
            <ToolIcon name="rules"/>{{ tr('处理规则', 'Processing rules') }}
            <svg class="rules-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
          </button>
        </h2>
        <button class="link push" :disabled="b.busy" @click="b.rules = { ...defaults }; custom = false">{{ tr('重置', 'Reset') }}</button>
      </div>
      <div id="processing-rules" class="rules-panel" :inert="!rulesOpen">
        <div class="rules-body">
          <fieldset class="rules" :disabled="b.busy">
            <div class="pair">
              <label class="tool-field">{{ tr('前缀', 'Prefix') }}<input v-model="r.prefix" class="control" maxlength="256" placeholder="Project_"/></label>
              <label class="tool-field">{{ tr('后缀', 'Suffix') }}<input v-model="r.suffix" class="control" maxlength="256" placeholder="_v2"/></label>
            </div>
            <div class="pair">
              <label class="tool-field">{{ tr('查找', 'Find') }}<input v-model="r.find" class="control" maxlength="256" :placeholder="tr('文件名', 'File stem')"/></label>
              <label class="tool-field">{{ tr('替换为', 'Replace with') }}<input v-model="r.replace" class="control" maxlength="256" :placeholder="tr('留空删除', 'Blank removes')"/></label>
            </div>
            <div class="row">
              <label class="check"><input v-model="r.regex" type="checkbox"/>{{ tr('正则表达式', 'Regex') }}</label>
              <label class="check"><input v-model="r.sensitive" type="checkbox"/>{{ tr('区分大小写', 'Case sensitive') }}</label>
            </div>
            <label class="check divider"><input v-model="r.numbering" type="checkbox"/>{{ tr('添加序号', 'Sequence numbering') }}</label>
            <div v-if="r.numbering" class="pair">
              <label class="tool-field">{{ tr('起始值', 'Start') }}<input v-model.number="r.start" class="control" type="number" min="0" max="999999999"/></label>
              <label class="tool-field">{{ tr('位数', 'Padding') }}<input v-model.number="r.padding" class="control" type="number" min="1" max="12"/></label>
            </div>
            <div class="tool-field">{{ tr('文件名大小写', 'Filename case') }}
              <YkSelect v-model="r.casing" :label="tr('文件名大小写', 'Filename case')" :options="[['keep',tr('保持原样','Keep original')],['upper',tr('全部大写','Uppercase')],['lower',tr('全部小写','Lowercase')]]"/>
            </div>
            <div class="tool-field">{{ tr('格式转换', 'Format conversion') }}
              <YkSelect v-model="r.format" :label="tr('格式转换', 'Format conversion')" :options="[['keep',tr('保持原样','Keep original')],['lower',tr('扩展名小写','Lowercase extension')],['jpeg','JPEG → JPG'],['txt','TXT → MD'],['csv','CSV → TSV']]"/>
            </div>
            <div class="row">
              <label class="check"><input v-model="r.trim" type="checkbox"/>{{ tr('移除行尾空白', 'Trim line ends') }}</label>
              <label class="check"><input v-model="r.lf" type="checkbox"/>CRLF → LF</label>
            </div>
            <div class="tool-field divider">{{ tr('输出目录', 'Output folder') }}
              <YkSelect v-model="folder" :label="tr('输出目录', 'Output folder')" :options="[['Output','Output'],['Export','Export'],['Archive','Archive'],['custom',tr('自定义…','Custom…')]]"/>
              <input v-if="custom" v-model="r.folder" class="control" :aria-label="tr('目录名','Folder name')" maxlength="255"/>
            </div>
            <div class="tool-field">{{ tr('重名处理', 'Conflicts') }}
              <YkSelect v-model="r.conflict" :label="tr('重名处理', 'Conflicts')" :options="[['suffix',tr('自动追加 (2)','Add suffix (2)')],['skip',tr('跳过','Skip')],['overwrite',tr('覆盖','Overwrite')]]"/>
            </div>
          </fieldset>
        </div>
      </div>
      <div v-if="b.error" class="section-bar error" role="alert">{{ b.error }}</div>
    </section>
  </div>
</template>
`,
  'src/components/CopyButton.vue': String.raw`<script setup lang="ts">
import { useAppearance } from '../composables/useAppearance'
import FeedbackAction from './FeedbackAction.vue'
import ToolIcon from './ToolIcon.vue'
const { text } = defineProps<{ text: string }>()
const { tr } = useAppearance()
function copy() { return navigator.clipboard.writeText(text) }
</script>

<template>
  <FeedbackAction class="btn btn-secondary" :disabled="!text" :action="copy" :source="text"
    :done="tr('已复制', 'Copied')" :failure="tr('请手动复制', 'Copy manually')">
    <ToolIcon name="copy"/>{{ tr('复制', 'Copy') }}
  </FeedbackAction>
</template>
`,
  'src/components/DiffTool.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import SegmentedControl from './SegmentedControl.vue'
const { tr } = useAppearance()
const before = ref('const version = 1\nconst theme = "light"\nexport { version, theme }')
const after = ref('const version = 2\nconst theme = "system"\nexport { version, theme }')
const inline = ref(false)
type Line = { text: string; kind: 'same' | 'add' | 'remove'; left?: number; right?: number }
const split = (s: string) => s ? s.split(/\r\n?|\n/) : []
const diff = computed(() => {
  const a = split(before.value), b = split(after.value)
  const m = a.length, n = b.length
  if ((m + 1) * (n + 1) > 4000000 || m + n > 15000) return null
  // 后缀最长公共子序列。每次向剩余公共行更多的一侧推进。
  const lengths = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      lengths[i]![j] = a[i] === b[j] ? lengths[i + 1]![j + 1]! + 1 : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!)
    }
  }
  const lines: Line[] = []
  let i = 0, j = 0
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) lines.push({ text: a[i]!, kind: 'same', left: ++i, right: ++j })
    else if (i < m && (j === n || lengths[i + 1]![j]! >= lengths[i]![j + 1]!)) lines.push({ text: a[i]!, kind: 'remove', left: ++i })
    else lines.push({ text: b[j]!, kind: 'add', right: ++j })
  }
  const pairs: (Line | undefined)[][] = []
  let removed: Line[] = [], added: Line[] = []
  function flush() {
    for (let k = 0; k < Math.max(removed.length, added.length); k++) pairs.push([removed[k], added[k]])
    removed = []; added = []
  }
  for (const line of lines) {
    if (line.kind === 'same') { flush(); pairs.push([line, line]) }
    else if (line.kind === 'remove') removed.push(line)
    else added.push(line)
  }
  flush()
  return { lines, pairs, add: n - lengths[0]![0]!, remove: m - lengths[0]![0]! }
})
</script>
<template>
  <section class="sheet panel stack">
    <div class="pair wide">
      <label class="tool-field">{{ tr('原文','Original') }}<textarea v-model="before" class="control editor" rows="7" spellcheck="false"/></label>
      <label class="tool-field">{{ tr('修改后','Modified') }}<textarea v-model="after" class="control editor" rows="7" spellcheck="false"/></label>
    </div>
    <div class="row">
      <SegmentedControl v-model="inline" :label="tr('对比视图', 'Diff view')"
        :options="[tr('并排', 'Side by side'), tr('行内', 'Inline')]"/>
      <template v-if="diff">
        <strong class="good">+{{ diff.add }} {{ tr('新增', 'added') }}</strong>
        <strong class="error">−{{ diff.remove }} {{ tr('删除', 'removed') }}</strong>
      </template>
    </div>
    <div v-if="!diff" class="error">{{ tr('文本行数过多，请分段对比。', 'Too many lines. Compare smaller sections.') }}</div>
    <div v-else class="code comparison">
      <div v-for="(row, i) in inline ? diff.lines.map(line => [line]) : diff.pairs" :key="i" class="diff-row">
        <div v-for="(line, j) in row" :key="j" class="diff-line" :class="line?.kind">
          <template v-if="line"><span class="line-no">{{ inline ? line.left ?? line.right : j ? line.right : line.left }} {{ line.kind === 'add' ? '+' : line.kind === 'remove' ? '−' : ' ' }}</span>{{ line.text }}</template>
        </div>
      </div>
    </div>
  </section>
</template>
`,
  'src/components/JsonTool.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import YkSelect from './YkSelect.vue'
import CopyButton from './CopyButton.vue'

const { tr } = useAppearance()
const text = ref('{\n  "project": "Studio",\n  "files": ["notes.txt", "data.csv"],\n  "local": true\n}')
const indent = ref('2')
const checked = ref(false)
const editor = ref<HTMLTextAreaElement>()

// WebKit 不一定在 SyntaxError 中返回位置。仅在解析失败时按 JSON 语法找第一个不匹配的词元。
function locate(source: string) {
  let i = 0
  const token = /"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[Ee][+-]?\d+)?|true|false|null/y
  function skip() { while (i < source.length && /[\t\r\n ]/.test(source[i]!)) i++ }
  function take(c: string) {
    skip()
    if (source[i] !== c) return false
    i++
    return true
  }
  function scalar(key = false) {
    skip()
    token.lastIndex = i
    if ((key && source[i] !== '"') || !token.test(source)) return false
    i = token.lastIndex
    return true
  }
  function value(): boolean {
    const object = take('{')
    if (!object && !take('[')) return scalar()
    const end = object ? '}' : ']'
    if (take(end)) return true
    do {
      if (object && (!scalar(true) || !take(':'))) return false
      if (!value()) return false
    } while (take(','))
    return take(end)
  }
  try { value(); skip() } catch { return i }
  return i
}
const result = computed(() => {
  let value: unknown
  try { value = JSON.parse(text.value) }
  catch (err) {
    const message = (err as Error).message
    const position = /position (\d+)/i.exec(message)?.[1]
    const offset = position ? Number(position) : locate(text.value)
    const lines = text.value.slice(0, offset).split(/\r?\n/)
    return { ok: false as const, offset, line: lines.length, column: lines.at(-1)!.length + 1, message }
  }
  const stats = { keys: 0, depth: 0, nodes: 0, arrays: 0, objects: 0 }
  const stack: [unknown, number][] = [[value, 1]]
  while (stack.length) {
    const [item, depth] = stack.pop()!
    stats.nodes++
    stats.depth = Math.max(stats.depth, depth)
    if (!item || typeof item !== 'object') continue
    if (Array.isArray(item)) stats.arrays++
    else { stats.objects++; stats.keys += Object.keys(item).length }
    for (const child of Object.values(item)) stack.push([child, depth + 1])
  }
  return { ok: true as const, value, stats }
})
const labels = computed(() => ({
  keys: tr('键', 'Keys'), depth: tr('深度', 'Depth'), nodes: tr('节点', 'Nodes'),
  arrays: tr('数组', 'Arrays'), objects: tr('对象', 'Objects'),
}))
const tooDeep = ref(false)
function validate() {
  checked.value = true
  if (result.value.ok) return
  const pos = result.value.offset
  editor.value?.focus()
  editor.value?.setSelectionRange(pos, pos + 1)
}
function format(minify: boolean) {
  if (!result.value.ok) return validate()
  try {
    text.value = JSON.stringify(result.value.value, null, minify ? 0 : indent.value === 'tab' ? '\t' : Number(indent.value))
    tooDeep.value = false
  } catch { tooDeep.value = true }
}
</script>

<template>
  <section class="sheet panel stack">
    <div class="row">
      <YkSelect v-model="indent" :label="tr('缩进', 'Indent')" :options="[['2',tr('2 空格','2 spaces')],['4',tr('4 空格','4 spaces')],['tab',tr('制表符','Tab')]]"/>
      <button class="btn btn-primary" @click="format(false)">{{ tr('格式化', 'Format') }}</button>
      <button class="btn btn-secondary" @click="format(true)">{{ tr('压缩', 'Minify') }}</button>
      <button class="btn btn-secondary" @click="validate">{{ tr('校验', 'Validate') }}</button>
      <CopyButton class="push" :text="text"/>
    </div>
    <textarea ref="editor" v-model="text" class="control editor" aria-label="JSON" rows="14" spellcheck="false" @input="checked = tooDeep = false"/>
    <div v-if="tooDeep" class="error" role="alert">{{ tr('层级过深，无法格式化。', 'Too deeply nested to format.') }}</div>
    <div v-else-if="!result.ok" class="error" role="alert">{{ tr('JSON 无效 · 行', 'Invalid JSON · Line') }} {{ result.line }} · {{ tr('列', 'Column') }} {{ result.column }} — {{ tr(result.offset >= text.length ? '内容提前结束，请补全 JSON。' : '请检查此处的值、引号、逗号或括号。', result.message) }}</div>
    <template v-else>
      <strong class="good" role="status">✓ {{ checked ? tr('校验通过', 'Validation passed') : tr('有效 JSON', 'Valid JSON') }}</strong>
      <div class="metrics"><div v-for="(label, key) in labels" :key="key" class="metric"><strong class="number">{{ result.stats[key] }}</strong>{{ label }}</div></div>
    </template>
  </section>
</template>
`,
  'src/components/LibraryView.vue': String.raw`<script setup lang="ts">
import { ref } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import type { Batch } from '../workbench/batch'
import type { Preset, Rules } from '../workbench/rules'
import FeedbackAction from './FeedbackAction.vue'
import { json } from '../workbench/output'

const { batch: b, history } = defineProps<{ batch: Batch; history: boolean }>()
const emit = defineEmits<{ back: [] }>()
const { tr, en } = useAppearance()
const name = ref('')
const edit = ref<Preset>()
const failure = ref(false)
const imported = ref<'ok' | 'error'>()
const input = ref<HTMLInputElement>()
function summary(r: Rules) {
  return [
    r.folder + '/', r.prefix && r.prefix + '…', r.suffix && '…' + r.suffix,
    r.find && r.find + ' → ' + (r.replace || '∅'), r.numbering && '#' + String(r.start).padStart(r.padding, '0'),
    r.casing === 'upper' ? 'ABC' : r.casing === 'lower' ? 'abc' : '',
    r.format === 'lower' ? tr('扩展名小写', 'Lowercase extension') : r.format === 'keep' ? '' : r.format.toUpperCase(),
    r.trim && tr('清理行尾', 'Trim'), r.lf && 'LF',
  ].filter(Boolean).join(' · ')
}
function save() {
  const p = edit.value
  failure.value = !b.save(name.value, p ? b.presets.indexOf(p) : -1, p?.rules)
  if (!failure.value) {
    edit.value = undefined
    name.value = ''
  }
}
function duplicate(p: Preset) {
  let n = 2
  while (!b.save(p.name.slice(0, 52) + ' (' + n + ')', -1, p.rules)) {
    if (++n > b.presets.length + 2) { failure.value = true; break }
  }
}
async function read() {
  const file = input.value?.files?.[0]
  if (!file || !input.value) return
  input.value.value = ''
  try { imported.value = file.size <= 4 * 1024 * 1024 && b.importList(await file.text()) ? 'ok' : 'error' }
  catch { imported.value = 'error' }
}
</script>

<template>
  <section v-if="history" class="sheet">
    <div class="section-bar row">
      <span class="hint">{{ tr('使用当前队列重新运行。只保存规则和结果统计，最多 100 条。', 'Re-run on the current queue. Only rules and totals are kept, up to 100 runs.') }}</span>
      <button class="link push" :disabled="!b.history.length" @click="b.history = []">{{ tr('清空历史', 'Clear history') }}</button>
    </div>
    <div v-if="!b.history.length" class="empty">{{ tr('运行批次后，结果将显示在这里。', 'Run a batch to see its results here.') }}</div>
    <article v-for="entry in b.history" :key="entry.date" class="row section-bar divider">
      <div class="grow">
        <strong>{{ entry.name }} · {{ new Date(entry.date).toLocaleString(en ? 'en-US' : 'zh-CN') }}</strong>
        <div class="hint">{{ summary(entry.rules) }}</div>
        {{ entry.count }} {{ tr('项', 'files') }} · {{ tr('成功', 'Success') }} {{ entry.success }} · {{ tr('失败', 'Failed') }} {{ entry.failed }} · {{ tr('跳过', 'Skipped') }} {{ entry.skipped }} · {{ (entry.duration / 1000).toFixed(2) }} s
      </div>
      <button class="btn btn-secondary" :disabled="b.busy || (!b.files.length && !entry.demo)" @click="b.rerun(entry); emit('back')">{{ tr('重新运行', 'Re-run') }}</button>
    </article>
  </section>
  <template v-else>
    <section class="sheet panel stack">
      <div class="row">
        <h2 class="section-title grow">{{ edit ? tr('重命名预设', 'Rename preset') : tr('保存当前规则', 'Save current rules') }}</h2>
        <button class="link" @click="input?.click()">{{ tr('导入 JSON', 'Import JSON') }}</button>
        <input ref="input" type="file" accept=".json,application/json" hidden @change="read"/>
        <FeedbackAction class="link" :disabled="!b.presets.length" :action="() => json('presets.json', b.presets)"
          :done="tr('已导出', 'Exported')">{{ tr('导出 JSON', 'Export JSON') }}</FeedbackAction>
      </div>
      <span class="hint">{{ summary(edit?.rules ?? b.rules) }}</span>
      <div class="row">
        <input v-model="name" class="control grow" :aria-label="tr('预设名称', 'Preset name')" maxlength="64" :placeholder="tr('输入预设名称', 'Preset name')" @keydown.enter="save"/>
        <button class="btn btn-primary" :disabled="!name.trim()" @click="save">{{ tr('保存', 'Save') }}</button>
        <button v-if="edit" class="link" @click="edit = undefined; name = ''; failure = false">{{ tr('取消', 'Cancel') }}</button>
      </div>
      <div v-if="failure" class="error" role="alert">{{ tr('检查名称是否重复、为空或规则无效。', 'Check for an empty or duplicate name or invalid rules.') }}</div>
      <div v-if="imported" role="status" :class="{ error: imported === 'error' }">{{ imported === 'ok' ? tr('已导入预设', 'Presets imported') : tr('导入失败，请选择有效的预设 JSON（最多 4 MB）。', 'Choose valid presets JSON up to 4 MB.') }}</div>
    </section>
    <section class="sheet">
      <div v-if="!b.presets.length" class="empty">{{ tr('保存预设后，可在命令面板快速应用。', 'Saved presets are available in the command palette.') }}</div>
      <article v-for="(p, i) in b.presets" :key="p.name" class="section-bar row library-row">
        <div class="grow"><strong>{{ p.name }}</strong><div class="hint">{{ summary(p.rules) }}</div></div>
        <div class="row">
          <button class="link" :disabled="b.busy" @click="b.apply(p); emit('back')">{{ tr('应用', 'Apply') }}</button>
          <button class="link" :disabled="!!edit" @click="edit = p; name = p.name; failure = false">{{ tr('重命名', 'Rename') }}</button>
          <button class="link" :disabled="!!edit || !!b.error || b.preset === p" @click="failure = !b.save(p.name, i)">{{ tr('用当前规则更新', 'Update rules') }}</button>
          <button class="link" @click="duplicate(p)">{{ tr('创建副本', 'Duplicate') }}</button>
          <button class="link error" :disabled="!!edit" @click="b.presets.splice(i, 1)">{{ tr('删除', 'Delete') }}</button>
        </div>
      </article>
    </section>
  </template>
</template>
`,
  'src/components/RegexTool.vue': String.raw`<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import { evaluate, type Results } from '../workbench/regex'
import YkSelect from './YkSelect.vue'
const { tr } = useAppearance()
const patterns: Record<string, string> = {
  email: '(?<user>[\\w.+-]+)@(?<domain>[\\w-]+(?:\\.[\\w-]+)+)',
  url: 'https?://[^\\s<>"\\u3002]+',
  phone: '(?<!\\d)(?:\\+?86[ -]?)?1[3-9]\\d{9}(?!\\d)',
  date: '\\b(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])\\b',
  ip: '\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b',
}
const pattern = ref(patterns.email!)
const preset = computed({
  get: () => Object.keys(patterns).find(k => patterns[k] === pattern.value) ?? 'custom',
  set: key => { pattern.value = patterns[key] ?? '' },
})
const flags = ref(['g', 'i'])
const text = ref('team@example.com · dev@example.net\nhttps://example.com/docs\n13800138000 · 2026-06-18 · 192.168.1.1')
const result = ref<Results>()
const timeout = ref(false)
watch([pattern, () => flags.value.join(''), text], ([pattern, flags, text], _, cleanup) => {
  result.value = undefined
  timeout.value = false
  if (!pattern) return
  cleanup(evaluate({ pattern, flags, text }, value => { result.value = value }, () => { timeout.value = true }))
}, { immediate: true })
const fragments = computed(() => {
  const parts: { value: string; match: boolean }[] = []
  let pos = 0
  for (const hit of result.value?.hits ?? []) {
    parts.push({ value: text.value.slice(pos, hit.index), match: false }, { value: hit.text || '∅', match: true })
    pos = hit.index + hit.text.length
  }
  parts.push({ value: text.value.slice(pos), match: false })
  return parts
})
</script>

<template>
  <section class="sheet panel stack">
    <div class="row">
      <YkSelect v-model="preset" :label="tr('常用表达式','Regex presets')" :options="[['custom',tr('自定义','Custom')],['email',tr('邮箱','Email')],['url','URL'],['phone',tr('中国大陆手机号','Mainland China phone')],['date',tr('ISO 日期','ISO date')],['ip','IPv4']]"/>
      <label v-for="flag in 'gimsu'" :key="flag" class="check"><input v-model="flags" type="checkbox" :value="flag"/>{{ flag }}</label>
    </div>
    <label class="tool-field">{{ tr('正则表达式', 'Pattern') }}<input v-model="pattern" class="control code" spellcheck="false"/></label>
    <div v-if="timeout || result?.invalid" class="error" role="alert">{{ timeout ? tr('匹配超时或无法启动，请简化表达式。', 'Matcher timed out or unavailable. Simplify the pattern.') : tr('正则表达式无效，请检查语法。', 'Invalid regular expression. Check the syntax.') }}</div>
    <div class="pair wide">
      <label class="tool-field">{{ tr('测试文本', 'Test text') }}<textarea v-model="text" class="control editor" rows="7" spellcheck="false"/></label>
      <div class="tool-field">{{ tr('匹配高亮', 'Highlights') }}<pre class="control editor highlight"><template v-for="(part, i) in fragments" :key="i"><mark v-if="part.match" class="mark">{{ part.value }}</mark><template v-else>{{ part.value }}</template></template></pre></div>
    </div>
    <h2 class="section-title" role="status">{{ tr('匹配结果', 'Matches') }} · {{ result?.hits.length ?? 0 }} {{ result?.limited ? tr('（仅显示前 500 条）', '(first 500 shown)') : '' }}</h2>
    <div v-for="(hit, i) in result?.hits" :key="i" class="row code divider">
      <span class="tag">{{ tr('索引', 'Index') }} {{ hit.index }}</span><strong>{{ hit.text || '∅' }}</strong>
      <span v-for="(group, j) in hit.groups" :key="j" class="hint">#{{ j + 1 }} = {{ group ?? '—' }}</span>
      <span v-for="(value, key) in hit.named" :key="key" class="hint">{{ key }} = {{ value ?? '—' }}</span>
    </div>
  </section>
</template>
`,
  'src/components/StatsTool.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import { statistics } from '../statistics'
import config from '../template-config.json'
import CopyButton from './CopyButton.vue'
const { tr } = useAppearance()
const text = ref('')
const stats = computed(() => statistics(text.value))
const labels = computed(() => ({
  characters: tr('总字符', 'Characters'), words: tr('空白分词', 'Words'), lines: tr('行数', 'Lines'),
  han: tr('汉字', 'Han characters'), letters: tr('英文字母', 'Letters'), digits: tr('数字', 'Digits'),
  spaces: tr('空白', 'Whitespace'), other: tr('其他', 'Other'), minutes: tr('阅读分钟', 'Reading minutes'),
}))
</script>
<template>
  <section class="sheet panel stack">
    <div class="row"><h2 class="section-title grow">{{ tr('实时统计', 'Live statistics') }}</h2><CopyButton :text="text"/></div>
    <textarea v-model="text" class="control editor" rows="12" :style="{ fontSize: config.fontSize + 'px' }" :aria-label="tr('待统计文本', 'Text to analyze')" :placeholder="tr('输入或粘贴文字…', 'Type or paste text…')"/>
    <div class="metrics" aria-live="polite"><div v-for="(label, key) in labels" :key="key" class="metric"><strong class="number">{{ stats[key] }}</strong>{{ label }}</div></div>
  </section>
</template>
`,
  'src/components/TimeTool.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import YkSelect from './YkSelect.vue'
import CopyButton from './CopyButton.vue'
import SegmentedControl from './SegmentedControl.vue'
const { tr, en } = useAppearance()
const stamp = ref(String(Date.now()))
const date = ref('')
const reverse = ref(false)
const ms = computed(() => Math.abs(Number(stamp.value)) >= 1e11)
const instant = computed(() => {
  const t = stamp.value.trim()
  const n = reverse.value ? Date.parse(date.value) : /^-?\d+(\.\d+)?$/.test(t) ? Number(t) * (ms.value ? 1 : 1000) : NaN
  return Number.isFinite(new Date(n).getTime()) ? new Date(n) : null
})
function sync(fromDate: boolean) {
  reverse.value = fromDate
  if (fromDate) stamp.value = instant.value ? String(instant.value.getTime()) : ''
  else date.value = instant.value?.toISOString() ?? ''
}
function now() { stamp.value = String(Date.now()); sync(false) }
now()
const mode = ref('base64')
const input = ref('')
const decode = ref(false)
const output = computed(() => {
  try {
    if (mode.value === 'url') return decode.value ? decodeURIComponent(input.value) : encodeURIComponent(input.value)
    if (decode.value) {
      const bytes = Uint8Array.from(atob(input.value), c => c.charCodeAt(0))
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    }
    const bytes = new TextEncoder().encode(input.value)
    let binary = ''
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return btoa(binary)
  } catch { return null }
})
</script>

<template>
  <section class="sheet panel stack">
    <div class="row">
      <h2 class="section-title grow">{{ tr('时间戳转换', 'Unix timestamp') }}</h2>
      <button class="btn btn-secondary" @click="now">{{ tr('现在', 'Now') }}</button>
    </div>
    <div class="pair wide">
      <label class="tool-field">{{ tr('时间戳（自动识别秒 / 毫秒）', 'Unix (auto seconds / ms)') }}<input v-model="stamp" class="control" @input="sync(false)"/></label>
      <label class="tool-field">{{ tr('日期字符串', 'Date string') }}<input v-model="date" class="control" @input="sync(true)"/></label>
    </div>
    <div v-if="instant" class="stack compact" aria-live="polite">
      <div>{{ tr('本地时间', 'Local time') }}　{{ instant.toLocaleString(en ? 'en-US' : 'zh-CN') }}</div>
      <div class="row">UTC　{{ instant.toISOString() }}<CopyButton :text="instant.toISOString()"/></div>
      <div class="row">{{ instant.getTime() / 1000 }} s · {{ instant.getTime() }} ms <CopyButton :text="stamp"/></div>
    </div>
    <div v-else class="error" role="alert">{{ tr('请输入有效的时间戳或日期。', 'Enter a valid timestamp or date.') }}</div>
  </section>
  <section class="sheet panel stack">
    <div class="row">
      <YkSelect v-model="mode" :label="tr('编码方式','Encoding')" :options="[['base64','Base64'],['url','URL']]"/>
      <SegmentedControl v-model="decode" :label="tr('转换方向', 'Conversion direction')"
        :options="[tr('编码', 'Encode'), tr('解码', 'Decode')]"/>
      <CopyButton class="push" :text="output ?? ''"/>
    </div>
    <div class="pair wide">
      <label class="tool-field">{{ tr('输入', 'Input') }}<textarea v-model="input" rows="6" class="control editor" spellcheck="false"/></label>
      <label class="tool-field">{{ tr('输出', 'Output') }}<textarea readonly :value="output ?? ''" rows="6" class="control editor"/></label>
    </div>
    <div v-if="output === null" class="error" role="alert">{{ tr('编码无效，请检查输入格式与 UTF-8。', 'Invalid data. Check the input format and UTF-8 encoding.') }}</div>
  </section>
</template>
`,
  'src/components/ToolIcon.vue': String.raw`<script setup lang="ts">
const paths = {
  batch: 'M3 7l9-4 9 4-9 4z M3 12l9 4 9-4M3 17l9 4 9-4',
  json: 'M9 3H7a2 2 0 0 0-2 2v4l-2 3 2 3v4a2 2 0 0 0 2 2h2M15 3h2a2 2 0 0 1 2 2v4l2 3-2 3v4a2 2 0 0 1-2 2h-2',
  regex: 'M14 3v14M8 6l12 8M8 14l12-8M6 18a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  diff: 'M3 4h18v16H3zM12 4v16M5.5 12h4m5 0h4m-2-2v4',
  stats: 'M4 5h16M12 5v14m-3 0h6M4 5v3m16-3v3',
  presets: 'M6 3h12v18l-6-4-6 4z',
  history: 'M3 11a9 9 0 1 1 2 7M3 4v7h7m2-4v6l3 2',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  image: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M17 8h-1',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  run: 'M6 4v16l13-8z', pause: 'M8 5v14m8-14v14',
  plus: 'M5 12h14m-7-7v14', download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  rules: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  arrow: 'M5 12h14m-6-6 6 6-6 6', copy: 'M9 9h11v12H9z M15 6V3H4v12h2',
  list: 'M3 6h1m4 0h13M3 12h1m4 0h13M3 18h1m4 0h13',
}
defineProps<{ name: keyof typeof paths }>()
</script>
<template>
  <svg class="tool-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>
`,
  'src/workbench/batch.ts': String.raw`import { type Ref, computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import { defaults, isPreset, isRecord, matcher, preview, splitName, transform, validRules } from './rules'
import { evaluate } from './regex'
import type { Plan, Preset, RecordEntry, Rules } from './rules'
import { archive, download, json, samples } from './output'

type Status = 'waiting' | 'running' | 'success' | 'failed' | 'skipped'
type Task = Plan & { index: number; file: File; status: Status; progress: number; output?: Blob }

export function useBatch() {
  const { tr } = useAppearance()
  const storageError = ref(false)
  function stored<T>(key: string, valid: (v: unknown) => v is T) {
    const list = ref<T[]>([]) as Ref<T[]>
    try {
      const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      if (!Array.isArray(data) || !data.every(valid)) throw new Error(key)
      list.value = data
    } catch { storageError.value = true }
    watch(() => list.value, value => {
      try { localStorage.setItem(key, JSON.stringify(value)) }
      catch { storageError.value = true }
    }, { deep: true })
    return list
  }
  const presets = stored<Preset>('workbench.presets.v1', isPreset)
  const history = stored<RecordEntry>('workbench.history.v1', isRecord)
  const rules = ref<Rules>({ ...defaults })
  const files = shallowRef<File[]>([])
  const demo = ref(false)
  const loading = ref(false)
  const loadError = ref(false)
  const active = ref(false)
  const paused = ref(false)
  const preparing = ref(false)
  const busy = computed(() => active.value || loading.value || preparing.value)
  const tasks = ref<Task[]>([])
  const last = ref<RecordEntry>()
  const packing = ref(false)
  const packError = ref(false)
  const dirty = ref(false)
  const stems = shallowRef<string[]>([])
  const matching = ref(false)
  const timeout = ref(false)
  watch([
    files, () => rules.value.regex && validRules(rules.value),
    () => rules.value.find, () => rules.value.replace, () => rules.value.sensitive,
  ], ([, enabled], _, cleanup) => {
    const r = rules.value
    matching.value = timeout.value = false
    stems.value = []
    if (!enabled || !r.find || !files.value.length) return
    matching.value = true
    cleanup(evaluate({
      pattern: r.find, flags: r.sensitive ? 'g' : 'gi',
      stems: files.value.map(file => splitName(file.name).stem), replacement: r.replace,
    }, result => {
      stems.value = result
      matching.value = false
    }, () => {
      timeout.value = true
      matching.value = false
    }))
  }, { flush: 'sync' })
  const error = computed(() => {
    if (timeout.value) return tr('正则匹配超时或不可用，请简化表达式。', 'Regex timed out or unavailable. Simplify the pattern.')
    try { matcher(rules.value) }
    catch { return tr('正则表达式无效，请检查括号和转义。', 'Invalid regex. Check brackets and escapes.') }
    return validRules(rules.value) ? '' : tr('请检查目录名、起始值和位数。', 'Check the folder name, start and padding.')
  })
  const canRun = computed(() => !busy.value && files.value.length > 0 && !error.value)
  const preset = computed(() => presets.value.find(p => JSON.stringify(p.rules) === JSON.stringify(rules.value)))
  const createTasks = (fixed?: Map<number, Plan>): Task[] => {
    const plan = preview(files.value, error.value || matching.value ? defaults : rules.value, stems.value, fixed)
    return plan.map((row, index) => ({
      ...row, index, file: files.value[index]!, progress: 0, status: 'waiting',
    }))
  }
  const rows = computed(() => !tasks.value.length || dirty.value ? createTasks() : tasks.value)
  watch(rules, () => { dirty.value = true }, { deep: true, flush: 'sync' })
  const failed = computed(() => tasks.value.filter(t => t.status === 'failed').length)
  const outputs = computed(() => tasks.value.filter(t => t.status === 'success' && t.output))
  function setFiles(next: File[], example: boolean) {
    files.value = next
    demo.value = example
    tasks.value = []
    last.value = undefined
    loadError.value = packError.value = false
  }
  function add(incoming: File[]) {
    if (busy.value || !incoming.length) return
    setFiles(demo.value ? incoming : [...files.value, ...incoming], false)
  }
  async function example() {
    if (busy.value) return
    loading.value = true
    try {
      const batch = await samples()
      setFiles([...files.value, ...batch], !files.value.length || demo.value)
    } catch { loadError.value = true }
    finally { loading.value = false }
  }
  function clear() {
    if (!busy.value) setFiles([], false)
  }
  function apply(p: Preset) {
    if (!busy.value) rules.value = { ...p.rules }
  }
  function save(name: string, at = -1, value = rules.value) {
    const p = { name: name.trim(), rules: { ...value } }
    if (!isPreset(p) || presets.value.some((other, i) => i !== at && other.name === p.name)) return false
    if (at < 0) presets.value.unshift(p)
    else presets.value.splice(at, 1, p)
    return true
  }
  function importList(raw: string) {
    let entries: unknown
    try { entries = JSON.parse(raw) } catch { return false }
    if (!Array.isArray(entries) || !entries.length || !entries.every(isPreset)) return false
    const names = new Set(presets.value.map(p => p.name))
    const incoming: Preset[] = []
    for (const entry of entries) {
      const base = entry.name.trim()
      let name = base, n = 2
      while (names.has(name)) name = base.slice(0, 52) + ' (' + n++ + ')'
      names.add(name)
      incoming.push({ name, rules: entry.rules })
    }
    presets.value = incoming.concat(presets.value)
    return true
  }

  let disposed = false
  onBeforeUnmount(() => { disposed = true })
  const tick = () => new Promise<void>(resolve => setTimeout(resolve, 65))
  async function run(retry = false) {
    if (!canRun.value || (retry && !failed.value)) return
    // 锁定输入再等待预览，避免快捷键比 Worker 返回得早而丢失请求。
    if (matching.value) {
      preparing.value = true
      while (matching.value && !disposed) await tick()
      preparing.value = false
      if (disposed || !canRun.value) return
    }
    const snapshot = { ...rules.value }
    const fixed = new Map<number, Plan>()
    if (retry) {
      for (const t of tasks.value) if (t.status !== 'failed') {
        fixed.set(t.index, { name: t.name, conflict: t.conflict, skip: t.skip, invalid: false })
      }
    }
    const plan = createTasks(fixed)
    const old = tasks.value
    tasks.value = plan.map((t, i) => fixed.has(i)
      ? { ...old[i]!, ...fixed.get(i)!, status: t.skip ? 'skipped' : old[i]!.status }
      : t)
    const pending = tasks.value.filter(t => !fixed.has(t.index))
    dirty.value = paused.value = packError.value = false
    active.value = true
    last.value = undefined
    const date = Date.now()
    const name = preset.value?.name ?? snapshot.folder
    try {
      for (const task of pending) {
        task.status = 'running'
        try {
          // 等待点也覆盖异步文件读取完成时的暂停，暂停期间不提交结果。
          for (let step = 1; step <= 8; step++) {
            await tick()
            while (paused.value && !disposed) await tick()
            if (disposed) return
            task.progress = step * 11
          }
          const output = task.invalid || task.skip ? undefined : await transform(task.file, snapshot)
          while (paused.value && !disposed) await tick()
          if (disposed) return
          task.output = output
          task.status = task.invalid ? 'failed' : task.skip ? 'skipped' : 'success'
        } catch { task.status = 'failed' }
        task.progress = 100
      }
      const count = (status: Status) => pending.filter(t => t.status === status).length
      last.value = {
        name, rules: snapshot, date, count: pending.length, demo: demo.value,
        duration: Date.now() - date, success: count('success'), failed: count('failed'), skipped: count('skipped'),
      }
      history.value = [last.value, ...history.value].slice(0, 100)
    } finally { active.value = false }
  }

  async function rerun(entry: RecordEntry) {
    if (busy.value) return
    apply(entry)
    if (!files.value.length && entry.demo) await example()
    if (!disposed) await run()
  }
  function manifest(csv: boolean) {
    if (!last.value) return
    const results = tasks.value.map(t => ({
      original: t.file.name, path: last.value!.rules.folder + '/' + t.name, type: t.file.type,
      bytes: t.file.size, outputBytes: t.status === 'success' ? t.output?.size : 0,
      status: t.status, conflict: t.conflict,
    }))
    if (!csv) return json('manifest.json', results)
    const quote = (value: unknown) => {
      const text = String(value)
      const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text
      return '"' + safe.replace(/"/g, '""') + '"'
    }
    const lines = [Object.keys(results[0]!), ...results.map(row => Object.values(row))]
    download('manifest.csv', new Blob(['\ufeff', lines.map(line => line.map(quote).join(',')).join('\r\n')], { type: 'text/csv' }))
  }
  async function zip() {
    if (!last.value || packing.value) return false
    const folder = last.value.rules.folder
    packing.value = true
    packError.value = false
    try { download(folder + '.zip', await archive(outputs.value.map(t => [folder + '/' + t.name, t.output!]))) }
    catch { packError.value = true }
    finally { packing.value = false }
    return !packError.value
  }
  return reactive({
    files, rules, presets, preset, history, rows, busy, active, paused, canRun, demo, loading, loadError,
    error, matching, storageError, packError, packing, failed, last, outputs, dirty,
    example, add, clear, run, rerun, apply, save, importList, manifest, zip,
  })
}
export type Batch = ReturnType<typeof useBatch>
`,
  'src/workbench/output.ts': String.raw`export function download(name: string, data: Blob) {
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function json(name: string, value: unknown) {
  download(name, new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let n = index
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0)
  return n
})

// 无压缩 ZIP，逐文件计算校验，归档直接引用源 Blob。超出 ZIP32 时拒绝截断。
export async function archive(entries: [string, Blob][]) {
  const body: BlobPart[] = []
  const directory: BlobPart[] = []
  let offset = 0, length = 0
  if (entries.length >= 65535) throw new RangeError('ZIP32')
  for (const [name, blob] of entries) {
    const path = new TextEncoder().encode(name)
    if (offset + blob.size + 30 + path.length >= 0xffffffff) throw new RangeError('ZIP32')
    let crc = -1
    const reader = blob.stream().getReader()
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      for (const byte of chunk.value) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]!
    }
    const header = new DataView(new ArrayBuffer(30))
    header.setUint32(0, 0x04034b50, true)
    header.setUint16(4, 20, true)
    header.setUint16(6, 0x800, true)
    header.setUint16(12, 33, true)
    header.setUint32(14, ~crc, true)
    header.setUint32(18, blob.size, true)
    header.setUint32(22, blob.size, true)
    header.setUint16(26, path.length, true)
    body.push(header, path, blob)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(4, 20, true)
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(header.buffer, 4))
    entry.setUint32(42, offset, true)
    directory.push(entry, path)
    length += 46 + path.length
    offset += 30 + path.length + blob.size
  }
  if (offset + length >= 0xffffffff) throw new RangeError('ZIP32')
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, entries.length, true)
  end.setUint16(10, entries.length, true)
  end.setUint32(12, length, true)
  end.setUint32(16, offset, true)
  return new Blob([...body, ...directory, end], { type: 'application/zip' })
}

export function size(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  return bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'
}

export async function samples() {
  const picture = (name: string, type: string, width: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = width * .75
    const ctx = canvas.getContext('2d')!
    const gradient = ctx.createLinearGradient(0, 0, width, width)
    gradient.addColorStop(0, '#6345fb')
    gradient.addColorStop(1, '#24d3cf')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, width, width)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(width * .5, width * .375, width * .18, 0, Math.PI * 2)
    ctx.fill()
    return new Promise<File>((resolve, reject) => canvas.toBlob(blob => {
      if (blob) resolve(new File([blob], name, { type }))
      else reject(new Error(type))
    }, type))
  }
  const doc = await archive([
    ['[Content_Types].xml', new Blob(['<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'])],
    ['_rels/.rels', new Blob(['<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'])],
    ['word/document.xml', new Blob(['<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>项目报告 · Q3</w:t></w:r></w:p></w:body></w:document>'])],
  ])
  return [
    await picture('IMG_2031.JPG', 'image/jpeg', 1920),
    new File([doc], '报告 终稿.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
    new File(['Review design   \r\nExport assets\t\r\n'], 'notes.txt', { type: 'text/plain' }),
    new File(['id,city,total\r\n1,Shanghai,206\r\n2,Tokyo,325\r\n'], 'data.CSV', { type: 'text/csv' }),
    await picture('logo.png', 'image/png', 512),
    new File(['# 会议记录  \r\n- 周五交付初稿  \r\n'], '会议记录.md', { type: 'text/markdown' }),
  ]
}
`,
  'src/workbench/regex.ts': String.raw`export type Hit = { index: number; text: string; groups: (string | undefined)[]; named: Record<string, string | undefined> }
export type Results = { hits: Hit[]; limited: boolean; invalid: boolean }
export type Request = { pattern: string; flags: string } & (
  { text: string } | { stems: string[]; replacement: string }
)

// 来自粘贴或导入的正则都在可终止的线程里求值。规则改变时立即取消旧任务。
export function evaluate<T extends Request>(
  input: T,
  done: (result: T extends { text: string } ? Results : string[]) => void,
  fail: () => void,
) {
  let worker: Worker | undefined
  let timer: number
  function stop() { clearTimeout(timer); worker?.terminate() }
  function error() { stop(); fail() }
  timer = window.setTimeout(() => {
    try {
      worker = new Worker(new URL('./regex.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = event => { stop(); done(event.data) }
      worker.onerror = error
      worker.postMessage(input)
      timer = window.setTimeout(error, 1500)
    } catch { error() }
  }, 75)
  return stop
}
`,
  'src/workbench/regex.worker.ts': String.raw`import type { Request, Results } from './regex'

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if ('stems' in data) {
    const regex = new RegExp(data.pattern, data.flags)
    self.postMessage(data.stems.map(stem => stem.replace(regex, data.replacement)))
    return
  }
  const { pattern, flags, text } = data
  const result: Results = { hits: [], limited: false, invalid: false }
  try {
    // matchAll 负责零长度匹配的 Unicode 游标推进。未选 g 时只取第一项。
    const global = flags.includes('g')
    const regex = new RegExp(pattern, global ? flags : flags + 'g')
    for (const match of text.matchAll(regex)) {
      if (result.hits.length >= 500) { result.limited = true; break }
      result.hits.push({ index: match.index!, text: match[0], groups: match.slice(1), named: match.groups ?? {} })
      if (!global) break
    }
  } catch { result.invalid = true }
  self.postMessage(result)
}
`,
  'src/workbench/rules.ts': String.raw`export const defaults = {
  prefix: '', suffix: '', find: '', replace: '', regex: false, sensitive: false,
  numbering: false, start: 1, padding: 3, casing: 'keep', format: 'lower',
  trim: false, lf: false, folder: 'Output', conflict: 'suffix',
}
export type Rules = typeof defaults
export type Preset = { name: string; rules: Rules }
export type RecordEntry = Preset & {
  date: number; count: number; success: number; failed: number; skipped: number; duration: number; demo: boolean
}

const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i
export function validName(name: string) {
  return !!name.trim() && !/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(name) && !reserved.test(name)
    && new TextEncoder().encode(name).length <= 255
}
export function matcher(r: Rules) {
  if (!r.find) return null
  const source = r.regex ? r.find : r.find.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
  return new RegExp(source, r.sensitive ? 'g' : 'gi')
}
export function validRules(value: unknown): value is Rules {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const r = value as Rules
  if (Object.keys(r).length !== Object.keys(defaults).length) return false
  for (const k of Object.keys(defaults) as (keyof Rules)[]) {
    const field = r[k]
    if (typeof field !== typeof defaults[k] || (typeof field === 'string' && field.length > 256)) return false
  }
  try { matcher(r) } catch { return false }
  return Number.isInteger(r.start) && r.start >= 0 && r.start <= 999999999
    && Number.isInteger(r.padding) && r.padding >= 1 && r.padding <= 12
    && ['keep', 'upper', 'lower'].includes(r.casing)
    && ['keep', 'lower', 'jpeg', 'txt', 'csv'].includes(r.format)
    && ['skip', 'overwrite', 'suffix'].includes(r.conflict) && validName(r.folder)
}

export function isPreset(value: unknown): value is Preset {
  const p = value as Preset | null
  return typeof p?.name === 'string' && !!p.name.trim() && p.name.length <= 64 && validRules(p.rules)
}
export function isRecord(value: unknown): value is RecordEntry {
  if (!isPreset(value)) return false
  const r = value as RecordEntry
  return typeof r.demo === 'boolean' && Number.isFinite(new Date(r.date).getTime())
    && [r.date, r.duration, r.count, r.success, r.failed, r.skipped].every(n => Number.isSafeInteger(n) && n >= 0)
    && r.count === r.success + r.failed + r.skipped
}

export function splitName(name: string) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? { stem: name.slice(0, dot), ext: name.slice(dot) } : { stem: name, ext: '' }
}
export function isText(file: File) {
  return file.type.startsWith('text/') || /\.(txt|md|csv|tsv|json|xml|ya?ml|log|js|ts|html|css|svg|ini|sql)$/i.test(file.name)
}
export type Plan = { name: string; conflict: boolean; skip: boolean; invalid: boolean }
const key = (name: string) => name.normalize('NFC').toLowerCase()

// 先分配整批目标名，覆盖时只保留最后一项。重试时保留已完成的输出。
export function preview(files: File[], rules: Rules, stems: string[], fixed = new Map<number, Plan>()) {
  const pattern = rules.regex ? null : matcher(rules)
  const used = new Map<string, Plan>()
  for (const row of fixed.values()) if (!row.skip) used.set(key(row.name), row)
  const next = new Map<string, number>()
  return files.map((file, i) => {
    const previous = fixed.get(i)
    if (previous) return previous
    let { stem, ext } = splitName(file.name)
    if (rules.regex && rules.find) stem = stems[i] ?? stem
    else if (pattern) stem = stem.replace(pattern, () => rules.replace)
    const number = rules.numbering ? '_' + String(rules.start + i).padStart(rules.padding, '0') : ''
    stem = rules.prefix + stem + rules.suffix + number
    if (rules.casing === 'lower') stem = stem.toLowerCase()
    if (rules.casing === 'upper') stem = stem.toUpperCase()
    if (rules.format === 'lower') ext = ext.toLowerCase()
    if (rules.format === 'jpeg' && /^\.jpeg$/i.test(ext)) ext = '.jpg'
    if (rules.format === 'txt' && /^\.txt$/i.test(ext)) ext = '.md'
    if (rules.format === 'csv' && /^\.csv$/i.test(ext)) ext = '.tsv'
    const target = key(stem + ext)
    const existing = used.get(target)
    const row = { name: stem + ext, conflict: !!existing, skip: false, invalid: !stem.trim() || !validName(stem + ext) }
    if (row.invalid) return row
    if (existing) {
      existing.conflict = true
      if (rules.conflict === 'suffix') {
        let n = next.get(target) ?? 2
        do { row.name = stem + ' (' + n++ + ')' + ext } while (used.has(key(row.name)))
        next.set(target, n)
        row.invalid = !validName(row.name)
      } else if (rules.conflict === 'skip') row.skip = true
      else existing.skip = true
    }
    if (!row.skip && !row.invalid) used.set(key(row.name), row)
    return row
  })
}

// 仅替换引号外的分隔符，保留含逗号、引号或换行的字段。
function toTsv(text: string) {
  let quoted = false
  return text.replace(/"|,/g, token => {
    if (token === '"') quoted = !quoted
    return token === ',' && !quoted ? '\t' : token
  })
}
export async function transform(file: File, rules: Rules): Promise<Blob> {
  const csv = rules.format === 'csv' && /\.csv$/i.test(file.name)
  if (!isText(file) || !(csv || rules.trim || rules.lf)) return file
  let text = await file.text()
  if (rules.lf) text = text.replace(/\r\n/g, '\n')
  if (rules.trim) text = text.replace(/[ \t]+$/gm, '')
  if (csv) text = toTsv(text)
  return new Blob([text], { type: 'text/plain;charset=utf-8' })
}
`,
  'src/styles.css': String.raw`@import './appearance.css';

:root {
  --titlebar-height: 62px;
  scroll-padding-top: calc(var(--titlebar-height) + 1rem);
  --gap: clamp(1rem, 1.6vw, 1.4rem);
  --pad: clamp(1rem, 1.65vw, 1.5rem);
  --wash: color-mix(in srgb, var(--yk-primary) 9%, transparent);
  --quiet: color-mix(in srgb, var(--ink) 3%, transparent);
  --success: #087453;
  --error: #be3247;
  --warning: #985300;
}
[data-mode=dark] { --success: #66dbb3; --error: #ff92a2; --warning: #ffc476; }
[data-density=compact] { --gap: .8rem; --pad: .85rem; }
[data-density=spacious] { --gap: 1.55rem; --pad: 1.6rem; }
.desk-width { width: min(calc(100% - clamp(2rem, 4.5vw, 5rem)), var(--yk-content)); margin-inline: auto; }
.titlebar {
  position: sticky; top: 0; z-index: 40; height: var(--titlebar-height);
  background: color-mix(in srgb, var(--panel) 82%, transparent);
  -webkit-backdrop-filter: blur(16px) saturate(1.3);
  backdrop-filter: blur(16px) saturate(1.3);
  border-bottom: 1px solid var(--line);
}
.bar, .logo, .offline, .launcher, .nav-item, .section-title, .row, .check, .filename, .file-mark,
.segments, .command, .palette-search, .status, .link { display: flex; align-items: center; gap: .65rem; }
.bar { height: 100%; }
.bar .appearance-btn { width: 34px; height: 34px; }
.tool-icon { flex: none; width: 1.1rem; height: 1.1rem; }
.logo {
  flex: none; width: 2.15rem; height: 2.15rem; justify-content: center;
  border-radius: 29%; color: white; background: linear-gradient(145deg, var(--yk-primary), var(--fill));
  box-shadow: 0 3px 9px -3px var(--yk-primary), inset 0 1px 2px #ffffff60;
}
.logo .tool-icon { width: 1.5rem; height: 1.5rem; stroke-width: 2; }
.brand-name { flex: none; max-width: 36%; font-size: 1.1rem; letter-spacing: -.03em; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; }
.offline, .tag, .count {
  font-size: .73rem; color: var(--brand); font-weight: 550; line-height: 1.65; white-space: nowrap;
  padding: .05rem .45rem; border-radius: 6px; background: var(--wash); flex: none;
}
.offline { color: var(--success); background: color-mix(in srgb, var(--success) 9%, transparent); padding: .19rem .6rem; margin-left: .45rem; border-radius: 2rem; gap: .3rem; }
.offline .tool-icon { width: .85rem; height: .85rem; }
.launcher { height: 34px; margin-left: auto; color: var(--muted); font-size: .82rem; border: 1px solid var(--line); border-radius: var(--radius); padding: 0 .55rem; background: var(--quiet); }
@media (hover: hover) and (pointer: fine) {
  .launcher:hover { color: var(--brand); border-color: currentColor; }
}
.launch-label { margin-right: 2rem; }
.launcher kbd, .run-hint, .command kbd { font: 500 .77rem/1.45 -apple-system, sans-serif; border: 1px solid var(--line); background: var(--surface); padding: 0 .3rem; border-radius: 5px; }
.workspace { display: grid; grid-template-columns: 10.6rem minmax(0, 1fr); align-items: start; gap: clamp(1.1rem, 2vw, 2rem); padding-block: 1.65rem 3rem; font-size: .86rem; }
.nav { display: grid; gap: 1.65rem; position: sticky; top: calc(var(--titlebar-height) + 1rem); padding-top: .45rem; }
.nav-group { display: grid; gap: .28rem; }
.eyebrow { padding: 0 .8rem .35rem; margin: 0; font-size: .72rem; letter-spacing: .07em; color: var(--muted); font-weight: 600; }
.nav-item { min-height: 2.65rem; padding: .5rem .72rem; font-weight: 500; border-radius: var(--radius); color: var(--muted); transition: color var(--duration) var(--ease), background-color var(--duration) var(--ease); }
@media (hover: hover) and (pointer: fine) {
  .nav-item:hover, .command:hover { background-color: var(--quiet); }
}
.nav-item[aria-current], .command[aria-selected=true] { color: var(--brand); background-color: color-mix(in srgb, var(--yk-primary) 12%, var(--panel)); font-weight: 620; }
.count, .push, .command kbd { margin-left: auto; }
.count { border-radius: 1rem; background: var(--panel); }
.stack, .rules, .tool-field { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); align-content: start; min-width: 0; }
.row { flex-wrap: wrap; }
.grow, .control.grow { flex: 1 1 11rem; min-width: 0; }
.heading { justify-content: space-between; }
.page-title { margin: 0; font-size: 1.55rem; line-height: 1.35; letter-spacing: -.04em; }
.workspace .btn { min-height: 2.32rem; padding: .46rem .9rem; font-size: .84rem; gap: .45rem; }
.run-hint { background: #ffffff1c; border-color: #ffffff33; }
.sheet { min-width: 0; border-radius: calc(var(--radius) * 1.45); border: 1px solid var(--line); background: var(--panel); box-shadow: var(--shadow); backdrop-filter: var(--frost); }
.sheet:focus-within { z-index: 1; }
.panel { padding: var(--pad); }
.section-bar { padding: .9rem var(--pad); }
.section-title { margin: 0; font-size: 1rem; letter-spacing: -.015em; gap: .5rem; line-height: 1.5; }
.section-title .tool-icon { color: var(--brand); }
.link { font-size: .81rem; color: var(--brand); gap: .3rem; font-weight: 550; min-height: 1.85rem; }
@media (hover: hover) and (pointer: fine) {
  .link:hover:not(:disabled) { text-decoration: underline; }
}
.hint, .subdued { color: var(--muted); font-size: .79rem; font-weight: 400; }
.error, [data-status=failed] { color: var(--error); }
.good, [data-status=success] { color: var(--success); }
.warning { color: var(--warning); }
.empty { padding: 3rem 1rem; text-align: center; color: var(--muted); }
.divider, .library-row + .library-row { padding-top: .8rem; border-top: 1px solid var(--line); }
.to-top { position: fixed; bottom: calc(1rem + env(safe-area-inset-bottom)); right: 1rem; background: var(--surface); box-shadow: var(--shadow); border: 1px solid var(--line); z-index: 2; }
@media (hover: hover) and (pointer: fine) {
  .to-top:hover { background: var(--surface); }
}

/* 两层文字共占同一格，反馈期间不挤动相邻操作。 */
.workspace .feedback-action {
  display: inline-grid; grid-template-columns: minmax(0, 1fr); max-width: 100%;
  transition: transform min(140ms, var(--duration)) var(--ease), box-shadow min(140ms, var(--duration)) var(--ease);
}
.feedback-label {
  display: flex; grid-area: 1 / 1; align-items: center; justify-content: center; gap: .32rem;
  transition: opacity min(140ms, var(--duration)) ease;
}
.feedback-label[aria-hidden=true] { opacity: 0; pointer-events: none; }
.filename .feedback-label { justify-content: start; }
.manifest-actions .feedback-action { padding-inline: .45rem; background: var(--wash); border-radius: var(--radius); }
.manifest-actions .is-done { color: var(--success); background: color-mix(in srgb, var(--success) 9%, transparent); }
@media (prefers-reduced-motion: no-preference) {
  html:not([data-motion='reduced']) .workspace .feedback-action:enabled:active { transform: scale(.97); }
}
@media (hover: none), (pointer: coarse) {
  .workspace { --lift: 0px; }
}

/* 处理队列和规则检查器 */
.batch-grid { display: grid; grid-template-columns: minmax(0, 1fr) clamp(17.5rem, 25vw, 20rem); align-items: start; gap: var(--gap); }
.file-drop {
  position: relative; isolation: isolate;
  justify-content: center; padding: 1.35rem 1rem; gap: clamp(1rem, 2vw, 1.75rem);
  border: 1.5px dashed color-mix(in srgb, var(--yk-primary) 48%, var(--line)); border-radius: calc(var(--radius) * 1.45);
  background: linear-gradient(105deg, color-mix(in srgb, var(--yk-primary) 7%, var(--panel)), color-mix(in srgb, var(--yk-secondary) 4%, var(--panel)));
  transition: border-color var(--duration) var(--ease), box-shadow var(--duration) var(--ease);
}
.folder-art { width: 6.75rem; filter: drop-shadow(0 8px 8px color-mix(in srgb, var(--yk-primary) 16%, transparent)); transition: transform var(--duration) var(--ease); }
.file-drop::before {
  content: ''; position: absolute; inset: -1px; border-radius: inherit; pointer-events: none; z-index: -1;
  background: var(--wash); border: 1px solid var(--brand);
  box-shadow: 0 0 0 3px var(--wash), 0 0 18px var(--wash), inset 0 0 24px var(--wash);
  opacity: var(--drop-opacity, 0); transition: opacity min(160ms, var(--duration)) ease;
}
.file-drop[aria-disabled=false]:is(.dragging, :focus-within) { --drop-opacity: 1; --drop-animation: breathe; }
@media (hover: hover) and (pointer: fine) {
  .file-drop[aria-disabled=false]:hover { --drop-opacity: 1; --drop-animation: breathe; }
}
@media (prefers-reduced-motion: no-preference) {
  html:not([data-motion='reduced']) .file-drop::before { animation: var(--drop-animation, none) 2.8s ease-in-out infinite; }
  html:not([data-motion='reduced']) .dragging .folder-art { transform: translateY(-3px) rotate(-5deg); }
}
@keyframes breathe { 50% { opacity: .64; } }
.drop-copy .section-title { font-size: 1.08rem; }
.drop-copy .hint { margin: .18rem 0 .72rem; }
.drop-copy .btn { min-height: 2rem; padding: .35rem .75rem; color: var(--brand); }
.scroll-table { overflow: auto; max-height: 58vh; border-radius: 0 0 var(--radius) var(--radius); }
.files { border-collapse: collapse; width: 100%; min-width: 33rem; font-size: .8rem; font-variant-numeric: tabular-nums; text-align: left; }
.cell { padding: .74rem .5rem; border-top: 1px solid var(--line); font-weight: 450; }
.cell:first-child { padding-left: var(--pad); width: 29%; }
.cell:last-child { padding-right: var(--pad); min-width: 5.8rem; color: var(--muted); }
.files thead .cell { position: sticky; top: 0; background: color-mix(in srgb, var(--ink) 4%, var(--surface)); padding-block: .56rem; font-size: .75rem; color: var(--muted); z-index: 1; }
.meta { color: var(--muted); font-size: .75rem; white-space: nowrap; max-width: 6rem; overflow: hidden; text-overflow: ellipsis; }
.target { color: var(--brand); width: 28%; }
.conflict { background: color-mix(in srgb, var(--warning) 7%, transparent); }
.filename { gap: .48rem; white-space: normal; text-align: left; overflow-wrap: anywhere; }
.file-mark { width: 1.8rem; height: 1.95rem; color: var(--brand); flex: none; background: var(--wash); border-radius: 7px; justify-content: center; }
.file-mark:is([data-type=JPG],[data-type=JPEG],[data-type=PNG]) { color: #b85c18; background: #f9a54422; }
.file-mark:is([data-type=DOCX],[data-type=MD]) { color: #3074e2; background: #5488ff20; }
.file-mark:is([data-type=CSV],[data-type=TSV]) { color: var(--success); background: #38c39221; }
.status { font-size: .73rem; gap: .3rem; white-space: nowrap; }
.status::before { content: ''; background: currentColor; border-radius: 50%; width: .36rem; height: .36rem; flex: none; }
[data-status] .status { color: var(--state, var(--muted)); }
[data-status=running] { --state: var(--brand); }
[data-status=success] { --state: var(--success); }
[data-status=failed] { --state: var(--error); }
.track { height: 3px; border-radius: 3px; background: var(--line); overflow: hidden; margin-top: .25rem; }
.fill { height: 100%; background: var(--state, var(--muted)); transform-origin: left; transition: transform min(100ms, var(--duration)) linear; }
.batch-progress {
  --state: var(--brand); padding: 0 var(--pad) .75rem; color: var(--state); font-size: .78rem; font-variant-numeric: tabular-nums;
}
.batch-progress .track { flex: 1; height: 5px; margin: 0; position: relative; }
.batch-progress .fill { background: var(--yk-primary); border-radius: inherit; }
.progress-value { min-width: 4.2rem; text-align: right; font-weight: 600; }
.batch-progress.is-complete { --state: var(--success); }
@media (prefers-reduced-motion: no-preference) {
  html:not([data-motion='reduced']) .batch-progress.pulsing .track::after {
    content: ''; position: absolute; inset: 0; background: var(--yk-accent); opacity: 0;
    animation: batch-complete calc(2 * var(--duration)) ease-out;
  }
}
@keyframes batch-complete { 35% { opacity: .6; } }
.rules-toggle { display: flex; align-items: center; gap: .5rem; min-height: 1.85rem; border-radius: var(--radius); }
.rules-chevron {
  width: 1rem; height: 1rem; flex: none; fill: none; stroke: var(--muted); stroke-width: 1.8;
  stroke-linecap: round; stroke-linejoin: round; transition: transform var(--duration) var(--ease);
}
.rules-toggle[aria-expanded=false] .rules-chevron { transform: rotate(-90deg); }
.rules-panel { display: grid; grid-template-rows: 1fr; transition: grid-template-rows var(--duration) var(--ease); }
.rules-panel[inert] { grid-template-rows: 0fr; }
.rules-body { min-height: 0; min-width: 0; overflow: clip; }
/* 展开时允许聚焦控件的下拉列表越过面板边缘。 */
.rules-panel:not([inert]) .rules-body:focus-within { overflow: visible; }
.rules { padding: .8rem var(--pad) .95rem; margin: 0; border: none; border-top: 1px solid var(--line); gap: .66rem; }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .8rem; }
.tool-field { font-size: .8rem; gap: .28rem; font-weight: 520; color: var(--muted); --select-size: .83rem; --select-padding: .42rem .62rem; }
.control {
  width: 100%; min-width: 0; max-width: 100%; color: var(--ink); background: var(--quiet);
  border: 1px solid var(--line); border-radius: var(--radius); min-height: 2.25rem;
  padding: .36rem .65rem; font: inherit; font-weight: 400; transition: border-color var(--duration) var(--ease);
}
.control:focus { outline: none; border-color: var(--brand); box-shadow: 0 0 0 3px var(--wash); }
.check { color: var(--muted); font-size: .78rem; cursor: pointer; gap: .38rem; }
.check input { margin: 0; width: .94rem; height: .94rem; accent-color: var(--fill); }
.rules:disabled { opacity: .72; }
.rules .row { gap: .38rem .8rem; }

/* 纯文本工具 */
.code, .editor { font: .86rem/1.7 ui-monospace, SFMono-Regular, Menlo, monospace; }
.editor { padding: .9rem; resize: vertical; tab-size: 4; }
.highlight { white-space: pre-wrap; margin: 0; overflow: auto; max-height: 24rem; }
.mark { background: color-mix(in srgb, var(--yk-accent) 34%, transparent); color: var(--ink); }
.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(7rem, 100%), 1fr)); gap: .65rem; }
.metric { padding: .75rem; background: var(--quiet); border-radius: var(--radius); color: var(--muted); font-size: .79rem; }
.number { display: block; font-size: 1.35rem; color: var(--brand); }
.compact { gap: .4rem; }
.segments {
  position: relative; background: var(--quiet); border-radius: var(--radius); padding: .23rem; gap: 0; border: 1px solid var(--line);
}
.segment-pill {
  position: absolute; inset: .23rem auto .23rem 0; pointer-events: none;
  border-radius: calc(var(--radius) * .8); background: var(--surface); box-shadow: var(--shadow);
  transition: transform var(--duration) var(--ease), width var(--duration) var(--ease);
}
[data-mode=dark] .segment-pill { background: color-mix(in srgb, var(--yk-primary) 19%, var(--surface)); }
.segment { position: relative; padding: .3rem .8rem; border-radius: calc(var(--radius) * .8); font-size: .8rem; }
.segment[aria-pressed=true] { color: var(--brand); }
.comparison { overflow: auto; max-height: 50vh; border: 1px solid var(--line); border-radius: var(--radius); }
.diff-row { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0,1fr); }
.diff-line { display: flex; white-space: pre-wrap; padding: .18rem .62rem; overflow-wrap: anywhere; }
.diff-line + .diff-line { border-left: 1px solid var(--line); }
.line-no { color: var(--muted); margin-right: .6rem; min-width: 2rem; flex: none; }
.diff-line.add { background: color-mix(in srgb, var(--success) 14%, transparent); }
.diff-line.remove { background: color-mix(in srgb, var(--error) 14%, transparent); }

/* 原生对话框约束焦点，并在关闭时恢复触发按钮焦点。 */
html:has(.palette[open]) { overflow: hidden; }
.palette { margin: 12vh auto auto; width: min(34rem, 94vw); max-height: 80dvh; padding: 0; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: calc(var(--radius) * 1.5); box-shadow: 0 24px 90px #08092140; }
.palette[open] { animation: reveal var(--duration) var(--ease); }
.palette::backdrop { background: #10162750; backdrop-filter: blur(4px); }
@keyframes reveal { from { opacity: 0; transform: translateY(-8px) scale(.97); } }
.palette-search, .palette-foot { padding: .85rem 1.1rem; }
.query { flex: 1; min-width: 0; background: none; border: none; outline: none; }
.palette-search { border-bottom: 1px solid var(--line); }
.command-list { max-height: 52dvh; overflow: auto; padding: .4rem; }
.command-list .eyebrow { padding-top: .6rem; }
.command { padding: .56rem .8rem; width: 100%; border-radius: var(--radius); font-size: .87rem; white-space: normal; text-align: left; }
.palette-foot { border-top: 1px solid var(--line); color: var(--muted); font-size: .78rem; }

@media (min-width: 961px) {
  [data-layout=sidebar] .nav { background: var(--panel); border-radius: var(--radius); padding: .6rem; box-shadow: var(--shadow); }
  [data-layout=rail] .workspace { grid-template-columns: 5rem minmax(0, 1fr); }
  [data-layout=rail] .nav-item { flex-direction: column; gap: .25rem; font-size: .7rem; white-space: normal; line-height: 1.25; padding: .55rem .15rem; }
  [data-layout=rail] .nav { gap: .65rem; }
  [data-layout=rail] .eyebrow, [data-layout=rail] .count { display: none; }
}
@media (max-width: 1020px) {
  .workspace { grid-template-columns: 9.6rem minmax(0, 1fr); }
  .batch-grid { grid-template-columns: minmax(0, 1fr) 16.4rem; }
}
@media (max-width: 960px) {
  .workspace { grid-template-columns: minmax(0, 1fr); padding-top: .75rem; gap: .95rem; }
  .nav, .nav-group { display: flex; gap: .35rem; position: static; }
  .nav { overflow-x: auto; padding: .35rem; margin: 0 -.35rem; scrollbar-width: thin; }
  .nav-item { height: 32px; min-height: 0; padding: 0 12px; font-size: .875rem; }
  .nav-item[aria-current] { font-weight: 500; }
  .nav .eyebrow { display: none; }
}
@media (max-width: 800px) {
  .batch-grid { grid-template-columns: minmax(0, 1fr); }
  .rules { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rules .divider { padding: 0; border: 0; }
  .launch-label { display: none; }
}
@media (max-width: 620px) {
  .workspace { --gap: .9rem; --pad: .95rem; }
  .bar { gap: .4rem; }
  .offline { margin-left: 0; padding: .15rem .32rem; font-size: .68rem; }
  .brand-name { flex-shrink: 1; font-size: .96rem; }
  .logo { width: 1.8rem; height: 1.8rem; }
  .launcher { padding: 0 .3rem; }
  .launcher .tool-icon, .run-hint { display: none; }
  .page-title { font-size: 1.18rem; }
  .workspace .btn { font-size: .78rem; padding: .42rem .63rem; gap: .32rem; }
  .row { gap: .5rem; }
  .rules, .pair.wide { grid-template-columns: minmax(0, 1fr); }
  .rules .divider { padding-top: .7rem; border-top: 1px solid var(--line); }
  .file-drop { text-align: center; padding: 1rem .5rem; }
  .drop-copy .row, .drop-copy .section-title { justify-content: center; }
  .folder-art { width: 4rem; }
  /* 小屏按文件排列，保留列标题供辅助技术读取。 */
  .files { min-width: 0; display: block; }
  .files thead { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
  .files tbody { display: block; }
  .file-row {
    display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: .25rem .65rem; align-items: center;
    padding: .6rem var(--pad); border-top: 1px solid var(--line);
  }
  .file-row .cell { padding: 0; border: 0; width: auto; min-width: 0; }
  .file-row .target { grid-area: 2 / 1 / 3 / 3; padding-left: 2.3rem; }
  .file-row .cell:last-child { grid-area: 2 / 3; min-width: 3.2rem; }
  .file-row .meta { max-width: 4.2rem; }
  .file-row .filename { font-size: .77rem; }
  .file-row .target .filename { min-height: 1.5rem; }
  .file-row .status { font-size: .68rem; }
  .scroll-table { max-height: 55dvh; }
  .diff-line { font-size: .74rem; padding-inline: .2rem; }
  .line-no { min-width: 1.4rem; margin-right: .2rem; }
}
`,
  'src/components/SegmentedControl.vue': String.raw`<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const selected = defineModel<boolean>({ required: true })
defineProps<{ label: string; options: [string, string] }>()
const first = ref<HTMLButtonElement>()
const second = ref<HTMLButtonElement>()
const pill = ref<{ width: string; transform: string }>()
let observer: ResizeObserver

function measure() {
  const button = selected.value ? second.value : first.value
  if (!button?.offsetWidth) return
  pill.value = {
    width: button.offsetWidth + 'px',
    transform: 'translate3d(' + button.offsetLeft + 'px, 0, 0)',
  }
}
watch(selected, measure, { flush: 'post' })
onMounted(() => {
  // 切换语言或字号时，前一个选项的宽度也会影响后一个的位置。
  observer = new ResizeObserver(measure)
  observer.observe(first.value!)
  observer.observe(second.value!)
  measure()
})
onBeforeUnmount(() => observer.disconnect())
</script>

<template>
  <div class="segments" role="group" :aria-label="label">
    <span v-if="pill" class="segment-pill" aria-hidden="true" :style="pill"/>
    <button ref="first" type="button" class="segment" :aria-pressed="!selected" @click="selected = false">{{ options[0] }}</button>
    <button ref="second" type="button" class="segment" :aria-pressed="selected" @click="selected = true">{{ options[1] }}</button>
  </div>
</template>
`,
  'src/components/FeedbackAction.vue': String.raw`<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useAppearance } from '../composables/useAppearance'

const props = defineProps<{
  action: () => void | boolean | Promise<void | boolean>
  done: string
  failure?: string
  source?: string
}>()
const { tr } = useAppearance()
const feedback = ref(false)
const failed = ref(false)
let timer: number
let revision = 0

function reset() {
  revision++
  clearTimeout(timer)
  feedback.value = false
}
watch(() => props.source, reset)
onBeforeUnmount(reset)

async function perform() {
  const current = ++revision
  clearTimeout(timer)
  feedback.value = false
  let ok: boolean
  try { ok = (await props.action()) !== false }
  catch { ok = false }
  // 旧的剪贴板请求不能覆盖新内容或后一次点击的反馈。
  if (current !== revision) return
  // 淡出时保留上次文案，避免失败提示短暂闪回成功状态。
  failed.value = !ok
  feedback.value = true
  timer = window.setTimeout(reset, ok ? 1600 : 2500)
}
</script>

<template>
  <button type="button" class="feedback-action" aria-live="polite" aria-atomic="true" :class="{ 'is-done': feedback && !failed }" @click="perform">
    <span class="feedback-label" :aria-hidden="feedback"><slot/></span>
    <span class="feedback-label" :aria-hidden="!feedback">
      <template v-if="failed">{{ failure ?? tr('导出失败', 'Export failed') }}</template>
      <template v-else>{{ done }} <span aria-hidden="true">✓</span></template>
    </span>
  </button>
</template>
`,
};
