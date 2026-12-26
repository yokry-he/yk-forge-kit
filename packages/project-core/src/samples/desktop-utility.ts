import { spaAppearance } from './spa-appearance.js';

export const files: Record<string, string> = {
  ...spaAppearance('desktop'),
  "src/template-config.json": "{\n  \"name\": $M{app.name},\n  \"identifier\": $M{desktop.identifier},\n  \"theme\": $M{appearance.theme},\n  \"fontSize\": $M{editor.fontSize}\n}\n",
  "forgekit.template.json": "{\n  \"schemaVersion\": 1,\n  \"variables\": {\n    \"app.name\": {\n      \"label\": \"应用名称\",\n      \"default\": \"文字工坊\"\n    },\n    \"desktop.identifier\": {\n      \"label\": \"应用标识\",\n      \"default\": \"com.example.textutility\",\n      \"validation\": {\n        \"format\": \"desktop-identifier\",\n        \"maxLength\": 200\n      }\n    },\n    \"appearance.theme\": {\n      \"label\": \"外观主题\",\n      \"default\": \"system\",\n      \"type\": \"enum\",\n      \"options\": [\n        \"system\",\n        \"light\",\n        \"dark\"\n      ]\n    },\n    \"editor.fontSize\": {\n      \"label\": \"编辑字号\",\n      \"default\": 14,\n      \"type\": \"number\",\n      \"validation\": {\n        \"integer\": true,\n        \"min\": 10,\n        \"max\": 32\n      }\n    }\n  }\n}",
  'README.md': `# 文字工坊

运行 pnpm install 后使用 pnpm dev 预览，pnpm build 检查类型并生成 dist。原生窗口使用 pnpm tauri dev，需安装 Rust 和平台依赖。

src/App.vue 管理示例和空白文稿，src/statistics.ts 负责按 Unicode 码点统计。分词数按空白切分，行数包含空行，阅读时间按每分钟 300 个非空白字符估算。正文仅在内存中，关闭窗口后清除。

src/template-config.json 为公开配置。外观和字号在本机保存，已有偏好优先于初始配置。原生窗口保留默认 CSP，仅使用内置和本地壁纸。浏览器版另支持图片链接。复制需要系统剪贴板允许，失败时可手动复制选区。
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
  'src/components/ToolIcon.vue': `<script setup lang="ts">
const paths = {
  copy: 'M9 9h11v12H9z M15 6V3H4v12h2',
  select: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M8 12h8m-4-4v8',
  trim: 'M3 6h18M3 12h12M3 18h8m5-1 2 2 4-5',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  chart: 'M4 20V10m8 10V4m8 16v-7',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  focus: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  exit: 'M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6',
  pie: 'M10 4a8 8 0 1 0 10 10H10zM14 2v8h8a8 8 0 0 0-8-8Z'
}
defineProps<{ name: keyof typeof paths }>()
</script>
<template>
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="paths[name]" />
  </svg>
</template>
`,
  'src/App.vue': String.raw`<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
import config from './template-config.json'
import { useAppearance, useAppearanceRuntime } from './composables/useAppearance'
import AppearanceButton from './components/AppearanceButton.vue'
import ToolIcon from './components/ToolIcon.vue'
import YkSelect from './components/YkSelect.vue'
import { statistics } from './statistics'

useAppearanceRuntime()
const { tr, storageFailed } = useAppearance()
const brand = computed(() => config.name === '文字工坊' ? tr(config.name, 'Word Studio') : config.name)
watchEffect(() => { document.title = brand.value })
const example = computed(() => tr(
  '城市速写  /  05\n\n清晨 7:30，沿着河岸往东走。面包店刚把第一炉酸面包摆到橱窗里，街角的花店正在换水。桥下传来几声短促的车铃，一辆单车从树影里穿了过去。\n\n我在口袋里的小本子上写下三个词：光线、声音、气味。\n\n以前出门总带着相机，习惯把好看的画面留在相册里。最近换了一种记录方式，每天选一个熟悉的地方，坐上 15 分钟，试着用一小段文字写出它和昨天的不同。\n\nToday’s note — The river was quiet, but the city was already wide awake.',
  'City sketches  /  05\n\nAt 7:30 I walked east along the river. The bakery had just set out its first loaves of sourdough, and the florist was changing the water. A bicycle bell rang twice beneath the bridge.\n\nI wrote three words in my pocket notebook: light, sound, scent.\n\nI used to carry a camera everywhere. Lately I have been trying something different. Each day I spend 15 minutes in a familiar place and write down one thing that has changed since yesterday.\n\nToday’s note — The river was quiet, but the city was already wide awake.'
))
const sample = ref(true)
const edited = ref<string>()
const draft = ref('')
// 语言切换只能替换未动过的示例。两个文稿各自保留输入。
const text = computed({
  get: () => sample.value ? edited.value ?? example.value : draft.value,
  set: (value: string) => {
    if (sample.value) edited.value = value
    else draft.value = value
  }
})
const editor = ref<HTMLTextAreaElement>()
const focusMode = ref(false)
const serif = ref(false)
const size = ref(config.fontSize)
const sizeKey = 'word-studio-font'
try {
  const previous = Number(localStorage.getItem(sizeKey))
  if (Number.isInteger(previous) && previous >= 10 && previous <= 32) size.value = previous
} catch { storageFailed.value = true }
watch(size, value => {
  try { localStorage.setItem(sizeKey, String(value)) }
  catch { storageFailed.value = true }
})

const stats = computed(() => statistics(text.value))
const parts = computed(() => [
  { name: tr('汉字', 'Han characters'), count: stats.value.han, color: 'var(--yk-primary)' },
  { name: tr('英文字母', 'English letters'), count: stats.value.letters, color: 'var(--yk-secondary)' },
  { name: tr('数字', 'Digits'), count: stats.value.digits, color: '#f4a641' },
  { name: tr('空白', 'Whitespace'), count: stats.value.spaces, color: '#ea80a9' },
  { name: tr('其他', 'Other'), count: stats.value.other, color: '#98a3be' }
])
const ring = computed(() => {
  if (!stats.value.characters) return 'var(--line)'
  let n = 0
  return 'conic-gradient(' + parts.value.map(p => {
    const from = n
    n += p.count * 100 / stats.value.characters
    return p.color + ' ' + from + '% ' + n + '%'
  }).join(', ') + ')'
})
const confirm = ref(false)
const result = ref<'copied' | 'manual' | ''>('')
let timer: ReturnType<typeof setTimeout>
function reset() {
  clearTimeout(timer)
  result.value = ''
  confirm.value = false
}
watch([text, sample], reset)
onBeforeUnmount(reset)
function clearText() {
  if (confirm.value) {
    text.value = ''
    editor.value?.focus()
  } else {
    confirm.value = true
    clearTimeout(timer)
    timer = setTimeout(reset, 5000)
  }
}
async function copyText() {
  const value = text.value
  reset()
  try {
    await navigator.clipboard.writeText(value)
    if (value !== text.value) return
    result.value = 'copied'
  } catch {
    if (value !== text.value) return
    editor.value?.select()
    result.value = 'manual'
  }
  timer = setTimeout(reset, 3500)
}
</script>

<template>
  <div class="studio" :class="{ focused: focusMode }" @keydown.esc="reset">
    <header class="titlebar">
      <div class="desk-width title-inner">
        <h1 class="studio-title">
          <svg viewBox="0 0 36 36" class="studio-logo" aria-hidden="true">
            <rect width="36" height="36" rx="10" fill="currentColor"/>
            <path d="M9 25 12 13 24 8l4 4-5 12-12 3 6-6a3 3 0 1 0-2-2Z" fill="white"/>
            <path d="m21 6 9 9" stroke="var(--yk-accent)" stroke-width="3"/>
          </svg>
          <span class="studio-name">{{ brand }}</span>
        </h1>
        <span class="offline"><ToolIcon name="lock"/>{{ tr('本地处理', 'On device') }}</span>
        <AppearanceButton />
        <button class="btn btn-primary copy" :disabled="!text" @click="copyText">
          <ToolIcon name="copy"/>{{ result === 'copied' ? tr('已复制', 'Copied') : tr('复制全文', 'Copy text') }}
        </button>
      </div>
    </header>

    <main class="desk-width workspace">
      <section class="sheet pad">
        <div class="docbar">
          <button class="document" :aria-pressed="sample" @click="sample = true">
            <ToolIcon name="file"/>{{ tr('示例文稿', 'Example') }}
          </button>
          <button class="document" :aria-pressed="!sample" @click="sample = false">
            <ToolIcon name="file"/>{{ tr('我的文稿', 'My draft') }}
          </button>
          <button class="icon-btn focus" :aria-pressed="focusMode" :aria-label="focusMode ? tr('退出专注', 'Exit focus') : tr('专注模式', 'Focus mode')" :data-hint="focusMode ? tr('退出专注', 'Exit focus') : tr('专注模式', 'Focus mode')" @click="focusMode = !focusMode">
            <ToolIcon :name="focusMode ? 'exit' : 'focus'"/>
          </button>
        </div>
        <div class="tools">
          <YkSelect class="typeface" v-model="serif" :label="tr('字体', 'Typeface')"
            :options="[[false, tr('系统默认', 'System')], [true, tr('宋体', 'Serif')]]" />
          <div class="size-group">
            <button class="step" :disabled="size <= 10" :aria-label="tr('减小字号', 'Smaller type')" @click="size--">−</button>
            <output>{{ size }} px</output>
            <button class="step" :disabled="size >= 32" :aria-label="tr('增大字号', 'Larger type')" @click="size++">+</button>
          </div>
          <button class="action" :disabled="!text" :aria-label="tr('全选', 'Select all')" :data-hint="tr('全选', 'Select all')" @click="editor?.select()">
            <ToolIcon name="select"/><span class="action-label">{{ tr('全选', 'Select all') }}</span>
          </button>
          <button class="action" :disabled="!text.trim()" :aria-label="tr('整理空白', 'Tidy spaces')" :data-hint="tr('整理空白', 'Tidy spaces')" @click="text = text.trim().replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n')">
            <ToolIcon name="trim"/><span class="action-label">{{ tr('整理空白', 'Tidy spaces') }}</span>
          </button>
        </div>
        <textarea id="text" ref="editor" v-model="text" class="manuscript" :class="{ serif }" :aria-label="tr('待统计文本', 'Text to analyze')" :placeholder="tr('在这里输入或粘贴文字…', 'Type or paste your text here…')" :style="{ fontSize: size / 16 + 'rem' }" spellcheck="false" />
        <div class="doc-foot">
          <span role="status">{{ result === 'manual' ? tr('已全选，请手动复制', 'Selected. Copy manually.') : tr('关闭窗口后清除', 'Cleared when closed') }}</span>
          <button class="clear" :disabled="!text" @click="clearText" @blur="confirm = false">
            <ToolIcon name="trash"/>{{ confirm ? tr('确认清空？', 'Confirm?') : tr('清空文本', 'Clear text') }}
          </button>
        </div>
      </section>

      <aside class="inspector">
        <section class="sheet report">
          <h2 class="report-label"><ToolIcon name="chart"/>{{ tr('实时统计', 'Live statistics') }}</h2>
          <div class="measures" aria-live="polite" aria-atomic="true">
            <div class="measure"><strong class="figure">{{ stats.characters }}</strong>{{ tr('总字符', 'Characters') }}</div>
            <div class="measure"><strong class="figure">{{ stats.characters - stats.spaces }}</strong>{{ tr('不含空白', 'No spaces') }}</div>
            <div class="measure"><strong class="figure">{{ stats.words }}</strong>{{ tr('空白分词', 'Words') }}</div>
            <div class="measure"><strong class="figure">{{ stats.lines }}</strong>{{ tr('行数', 'Lines') }}</div>
          </div>
          <div class="reading"><ToolIcon name="clock"/>{{ tr('预计阅读', 'Reading time') }}<b class="minutes">{{ stats.minutes }} {{ tr('分钟', 'min') }}</b></div>
        </section>
        <section class="sheet report composition">
          <h2 class="report-label"><ToolIcon name="pie"/>{{ tr('字符构成', 'Character mix') }}</h2>
          <div class="mix">
            <div class="ring" :style="{ background: ring }" aria-hidden="true">
              <span class="ring-core">Aa</span>
            </div>
            <div class="legend">
              <div v-for="part in parts" :key="part.name" class="part">
                <i class="dot" :style="{ background: part.color }"></i>{{ part.name }}<b class="part-count">{{ part.count }}</b>
              </div>
            </div>
          </div>
        </section>
      </aside>
    </main>
    <footer class="desk-width studio-foot"><span>{{ config.identifier }}</span><span>UTF-8</span></footer>
  </div>
</template>
`,
  'src/styles.css': `@import './appearance.css';

.studio {
  --gap: clamp(1rem, 2.5vh, 1.8rem);
  --pad: clamp(1rem, 2vw, 1.65rem);
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}
[data-density='compact'] .studio { --gap: .8rem; --pad: 1rem; }
[data-density='spacious'] .studio { --gap: 2rem; --pad: 2rem; }
.desk-width { width: min(var(--yk-content), 100% - 2 * clamp(1rem, 3vw, 3rem)); margin-inline: auto; }
.titlebar { background: var(--panel); backdrop-filter: var(--frost); border-bottom: 1px solid var(--line); z-index: 2; }
.title-inner, .studio-title, .offline, .docbar, .document, .tools, .size-group, .action,
.doc-foot, .studio-foot, .clear, .report-label, .reading, .part { display: flex; align-items: center; gap: .65rem; }
.title-inner { min-height: 4.5rem; }
.studio-title { min-width: 0; margin: 0; font-size: 1.25rem; letter-spacing: -.025em; }
.studio-name { text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
.studio-logo { color: var(--yk-primary); width: 2.1rem; height: 2.1rem; flex: none; }
.offline { margin-left: .6rem; padding-left: 1.2rem; border-left: 1px solid var(--line); }
.offline, .doc-foot, .studio-foot, .reading { font-size: .83rem; color: var(--muted); }
.title-inner .appearance-btn { margin-left: auto; }
.copy { min-height: 2.625rem; font-size: .9rem; padding: .5rem 1rem; }
.workspace {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(19rem, 28vw, 23rem);
  gap: var(--gap);
  padding-top: calc(var(--gap) * 1.4);
}
.sheet { border-radius: calc(var(--radius) * 1.45); border: 1px solid var(--line); background: var(--panel); box-shadow: var(--shadow); backdrop-filter: var(--frost); }
.pad { display: grid; grid-template-rows: auto auto 1fr auto; grid-template-columns: minmax(0, 1fr); }
.docbar { padding: 0 var(--pad); gap: 1.4rem; border-bottom: 1px solid var(--line); }
.document { min-height: 3.8rem; position: relative; font-size: .925rem; font-weight: 600; color: var(--muted); }
.document[aria-pressed=true] { color: var(--brand); }
.document::after { content: ''; position: absolute; inset: auto 0 -1px; height: 3px; background: currentColor; transform: scaleX(0); transition: transform var(--duration) var(--ease); }
.document[aria-pressed=true]::after { transform: scaleX(1); }
.focus { margin-left: auto; }
.tools { gap: .55rem; padding: .65rem var(--pad); border-bottom: 1px solid var(--line); color: var(--muted); font-size: .845rem; }
.size-group, .step, .action, .clear { border-radius: var(--radius); min-height: 2.25rem; }
.size-group { border: 1px solid var(--line); background: var(--panel); color: var(--ink); }
.typeface { --select-padding: .2rem .5rem; --select-size: 1em; flex: none; min-width: 7.25em; }
.size-group { gap: .2rem; margin-right: auto; font-variant-numeric: tabular-nums; }
.step { width: 2rem; min-height: 2.125rem; font-size: 1rem; }
.action, .clear { gap: .45rem; padding: 0 .5rem; justify-content: center; transition: background var(--duration) var(--ease); }
.action:hover, .step:hover, .clear:hover { color: var(--brand); background: color-mix(in srgb, var(--yk-primary) 8%, transparent); }
.action::after { display: none; }
.manuscript {
  appearance: none; background: transparent; color: var(--ink); resize: none; border: 0;
  padding: var(--pad) calc(var(--pad) * 1.3); font-family: inherit; line-height: 2;
  width: 100%; min-width: 0; min-height: 18rem; height: 100%; letter-spacing: .025em;
  caret-color: var(--yk-primary); outline-offset: -3px;
}
.manuscript.serif { font-family: Georgia, 'Songti SC', serif; }
.doc-foot { justify-content: space-between; padding: .55rem var(--pad); border-top: 1px solid var(--line); }
.inspector { display: grid; gap: var(--gap); grid-template-columns: minmax(0, 1fr); grid-template-rows: 1fr 1fr; }
.report { display: flex; flex-direction: column; gap: 1rem; padding: var(--pad); }
.report-label { margin: 0; font-size: 1.04rem; }
.report-label > svg { color: var(--brand); }
.measures { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }
.measure { color: var(--muted); font-size: .81rem; background: color-mix(in srgb, var(--yk-primary) 5%, transparent); display: grid; align-content: center; padding: .7rem 1rem; border-radius: var(--radius); }
.figure { font-size: clamp(1.5rem, 2vw, 1.9rem); font-weight: 630; letter-spacing: -.03em; font-variant-numeric: tabular-nums; color: var(--ink); line-height: 1.35; }
.measure:first-child .figure { color: var(--brand); }
.minutes, .part-count { margin-left: auto; color: var(--ink); font-variant-numeric: tabular-nums; }
.mix { display: flex; flex: 1; align-items: center; gap: var(--pad); }
.ring { width: 42%; aspect-ratio: 1; border-radius: 50%; padding: 4%; }
.ring-core { display: grid; place-items: center; width: 100%; height: 100%; background: var(--surface); border-radius: 50%; font: 1.8rem Georgia, serif; }
.legend { flex: 1; display: grid; gap: .6rem; }
.part { font-size: .85rem; color: var(--muted); gap: .5rem; }
.dot { width: .55rem; height: .55rem; flex: none; border-radius: 50%; }
.studio-foot { justify-content: space-between; padding-block: 1.15rem; font-size: .76rem; }
.focused .inspector { display: none; }
.focused .workspace { grid-template-columns: minmax(0, 1fr); }
@media (min-width: 1060px) {
  :is([data-layout=sidebar],[data-layout=rail]) .pad { grid-template-columns: 11rem minmax(0, 1fr); grid-template-rows: auto 1fr auto; }
  :is([data-layout=sidebar],[data-layout=rail]) .docbar { grid-column: 1 / -1; }
  :is([data-layout=sidebar],[data-layout=rail]) .tools { flex-direction: column; align-items: stretch; border: 0; border-right: 1px solid var(--line); padding: 1rem; grid-row: 2 / 4; }
  :is([data-layout=sidebar],[data-layout=rail]) .size-group { margin: 0; justify-content: space-between; }
  [data-layout=rail] .pad { grid-template-columns: 4.5rem minmax(0, 1fr); }
  [data-layout=rail] .size-group { flex-direction: column-reverse; white-space: nowrap; font-size: .72rem; }
  [data-layout=rail] .action-label { display: none; }
  [data-layout=rail] .action::after { display: block; left: 110%; right: auto; top: 0; }
  [data-layout=rail] .typeface { --select-padding: .25rem 0; --select-size: .75rem; min-width: 0; }
  [data-layout=rail] .typeface .yk-trigger { flex-direction: column; gap: 0; }
  [data-layout=rail] .tools { padding-inline: .45rem; }
}
@media (max-width: 960px) {
  .action-label { display: none; }
  .action::after { display: block; }
  .action { width: 2.4rem; }
}
@media (max-width: 840px) {
  .workspace { grid-template-columns: minmax(0, 1fr); padding-top: 1rem; }
  .inspector { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: auto; }
  .manuscript { min-height: 35dvh; }
}
@media (max-width: 690px) {
  .studio, [data-density] .studio { --pad: 1rem; --gap: 1rem; }
  .inspector { grid-template-columns: minmax(0, 1fr); }
  .offline { display: none; }
  .title-inner { min-height: 4rem; gap: .5rem; }
  .studio-title { font-size: 1rem; gap: .4rem; }
  .copy { padding-inline: .65rem; font-size: .8rem; }
  .docbar { gap: 1rem; padding-inline: .8rem; }
  .document { gap: .3rem; font-size: .85rem; min-height: 3rem; }
  .tools { padding: .55rem; gap: .25rem; font-size: .76rem; }
  .typeface { --select-padding: .2rem; }
  .size-group { gap: 0; }
  .manuscript { padding: 1.15rem; }
  .report { gap: .75rem; }
  .measures { gap: .5rem; }
  .measure { padding: .55rem .8rem; }
}
`,
};
