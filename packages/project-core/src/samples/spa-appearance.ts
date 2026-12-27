import { selectMenu } from './select-menu.js';

/** 三个 Vue 单页样板共用同一套外观控件。仅桌面版读取 Tauri 环境和主题配置。 */
export function spaAppearance(preset: 'topnav' | 'sidebar' | 'desktop'): Record<string, string> {
  const platform = preset === 'desktop'
    ? "import { isTauri } from '@tauri-apps/api/core'\nimport config from '../template-config.json'\nexport const native = isTauri()\nconst defaults = { layout: 'topnav', mode: config.theme }\n"
    : "export const native = false\nconst defaults = { layout: '" + preset + "' }\n";
  return {
    'src/composables/useAppearance.ts': "import { computed, onBeforeUnmount, ref, watch } from 'vue'\n" + platform + String.raw`

export const palettes = [
  ['obsidian-violet', '曜石紫', 'Obsidian Violet'],
  ['sky-mint', '天青薄荷', 'Sky Mint'],
  ['morning-azure', '晨曦蓝', 'Morning Azure'],
  ['sakura-mist', '樱雾粉', 'Sakura Mist'],
  ['oat-paper', '燕麦纸', 'Oat Paper'],
  ['lilac-cloud', '丁香云', 'Lilac Cloud'],
  ['matcha-sage', '抹茶鼠尾草', 'Matcha Sage'],
  ['peach-apricot', '蜜桃杏', 'Peach Apricot'],
  ['glacier-silver', '冰川银', 'Glacier Silver'],
  ['indigo-breeze', '靛蓝微风', 'Indigo Breeze'],
] as const
export const wallpapers = [
  ['mist', '晨雾山峦', 'Mist'],
  ['prism', '流光棱镜', 'Prism'],
  ['warm', '暖光', 'Warm'],
  ['deep', '深海', 'Deep'],
] as const

const choices = {
  mode: ['light', 'dark', 'system'],
  palette: palettes.map((p) => p[0]),
  visualStyle: ['vibrant', 'minimal', 'wallpaper'],
  wallpaperMode: ['full', 'hero'],
  wallpaperId: wallpapers.map((w) => w[0]),
  layout: ['topnav', 'sidebar', 'rail'],
  width: ['centered', 'fluid'],
  density: ['comfortable', 'compact', 'spacious'],
  radius: ['balanced', 'sharp', 'soft'],
  surface: ['elevated', 'flat', 'glass'],
  motion: ['spring', 'subtle', 'reduced'],
  fontScale: ['md', 'sm', 'lg', 'xl'],
  lang: ['zh-CN', 'en'],
} as const
type Choice = keyof typeof choices
const limits = {
  wallpaperBlur: [6, 0, 24],
  wallpaperScrim: [35, 10, 85],
  wallpaperGlass: [78, 50, 95],
} as const
type Settings = { [K in Choice]: (typeof choices)[K][number] } & Record<keyof typeof limits, number> & {
    wallpaperCustom: string
    wallpaperExtracted: string[]
    contentWidthPct: number
    headerWidthPct: number
  }

// 内容宽度改为 60%–100% 的手动百分比；旧的 centered/fluid 偏好在没有百分比时映射过来。
export const contentWidthSlider = defaults.layout === 'sidebar'
function contentWidthPct(saved: Record<string, unknown>): number {
  const n = saved.contentWidthPct
  if (typeof n === 'number' && Number.isFinite(n)) return Math.min(100, Math.max(60, Math.round(n)))
  if (!contentWidthSlider) return 100
  if (saved.width === 'centered') return 85
  return 100
}
// 顶栏宽度独立于内容宽度；没有保存过时默认 100%，不跟随旧的 centered 映射。
function headerWidthPct(saved: Record<string, unknown>): number {
  const n = saved.headerWidthPct
  if (typeof n === 'number' && Number.isFinite(n)) return Math.min(100, Math.max(60, Math.round(n)))
  return 100
}

const storageKey = 'yk-theme-i18n'

export function wallpaperUrl(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^(https?:\/\/|data:image\/(png|jpeg|webp|gif|avif);base64,)/i.test(value)
  )
    return ''
  try {
    const url = new URL(value)
    if (native && url.protocol !== 'data:') return ''
    return url.username || url.password ? '' : url.href
  } catch {
    return ''
  }
}

function settings(saved: Record<string, unknown> = {}): Settings {
  const values = {} as Settings
  for (const key of Object.keys(choices) as Choice[]) {
    const options: readonly string[] = choices[key]
    const value = saved[key]
    Object.assign(values, {
      [key]: typeof value === 'string' && options.includes(value) ? value : options[0],
    })
  }
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const [fallback, min, max] = limits[key]
    const n = saved[key]
    values[key] =
      typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback
  }
  values.contentWidthPct = contentWidthPct(saved)
  values.headerWidthPct = headerWidthPct(saved)
  values.wallpaperCustom = wallpaperUrl(saved.wallpaperCustom)
  const pair = saved.wallpaperExtracted
  values.wallpaperExtracted =
    Array.isArray(pair) &&
    pair.length === 2 &&
    pair.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
      ? pair
      : []
  return values
}

export async function bitmap(source: string | File, extract = false) {
  if (typeof source !== 'string') return createImageBitmap(source)
  if (source.startsWith('data:')) {
    const [meta, data] = source.split(',')
    const bytes = Uint8Array.from(atob(data!), c => c.charCodeAt(0))
    return createImageBitmap(new Blob([bytes], { type: meta!.slice(5, -7) }))
  }
  const img = new Image()
  if (extract && /^https?:/.test(source)) img.crossOrigin = 'anonymous'
  img.referrerPolicy = 'no-referrer'
  img.src = source
  await img.decode()
  return img
}

// 单页应用在首次渲染前同步恢复偏好。损坏或禁用的存储不会阻止启动。
const storageFailed = ref(false)
function restore() {
  try {
    return settings({ ...defaults, ...JSON.parse(localStorage.getItem(storageKey) || '{}') })
  } catch {
    storageFailed.value = true
    return settings(defaults)
  }
}
const state = ref(restore())

export function useAppearance() {
  const en = computed(() => state.value.lang === 'en')
  const tr = (zh: string, english: string) => (en.value ? english : zh)
  return { state, tr, en, storageFailed }
}

// 只在根组件安装一次监听，系统模式随设备设置实时变化。
export function useAppearanceRuntime() {
  const { state, storageFailed } = useAppearance()
  const attrs = Object.keys(choices) as Choice[]
  const media = matchMedia('(prefers-color-scheme: dark)')
  function apply() {
    const root = document.documentElement
    const s = state.value
    for (const key of attrs) root.dataset[key] = s[key]
    root.dataset.modePref = s.mode
    if (s.mode === 'system') root.dataset.mode = media.matches ? 'dark' : 'light'
    root.lang = s.lang
    root.style.setProperty('--yk-wall-blur', s.wallpaperBlur + 'px')
    if (contentWidthSlider) {
      root.style.setProperty('--yk-content-pct', s.contentWidthPct + '%')
      root.style.setProperty('--yk-header-pct', s.headerWidthPct + '%')
    }
    root.style.setProperty('--yk-scrim', String(s.wallpaperScrim / 100))
    root.style.setProperty('--yk-glass', String(s.wallpaperGlass / 100))
    const active = s.visualStyle === 'wallpaper'
    root.style.setProperty('--yk-primary', active ? s.wallpaperExtracted[0] || '' : '')
    root.style.setProperty('--yk-secondary', active ? s.wallpaperExtracted[1] || '' : '')
  }
  apply()
  media.addEventListener('change', apply)
  onBeforeUnmount(() => media.removeEventListener('change', apply))
  watch(state, () => {
    apply()
    try {
      localStorage.setItem(storageKey, JSON.stringify(state.value))
      storageFailed.value = false
    } catch {
      storageFailed.value = true
    }
  }, { deep: true })
}
`,
    'src/components/AppearanceButton.vue': String.raw`<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import { bitmap, useAppearance } from '../composables/useAppearance'
import AppearanceControls from './AppearanceControls.vue'

const { state, tr } = useAppearance()
const panel = ref<InstanceType<typeof AppearanceControls>>()
const canvas = ref<HTMLCanvasElement>()
const failed = ref(false)

// 本地上传在画布上解码并绘制，无需开放 Tauri 的 data: 或 blob: 图片来源。
watchEffect(async (cleanup) => {
  const target = canvas.value
  const source = state.value.wallpaperCustom
  failed.value = false
  if (!target || !source) return
  let active = true
  cleanup(() => { active = false })
  try {
    const image = await bitmap(source)
    if (!active) return
    target.width = image.width
    target.height = image.height
    target.getContext('2d')?.drawImage(image, 0, 0)
  } catch {
    if (active) failed.value = true
  }
})
</script>
<template>
  <button
    class="icon-btn appearance-btn" type="button"
    :aria-label="tr('外观与语言', 'Appearance & language')"
    :data-hint="tr('外观与语言', 'Appearance & language')"
    aria-controls="appearance" aria-haspopup="dialog" @click="panel?.open()"
  >
  <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
    <path
      d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.2A2.8 2.8 0 0 0 20 11.6 8 8 0 0 0 12 3Z"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linejoin="round"
    />
    <circle cx="7.5" cy="11.5" r="1.2" fill="currentColor" />
    <circle cx="10.5" cy="7.5" r="1.2" fill="currentColor" />
    <circle cx="15" cy="7.5" r="1.2" fill="currentColor" />
  </svg>
  </button>
  <Teleport to="body">
    <div class="bg-layers" aria-hidden="true">
      <div class="aurora-layer"></div>
      <div class="wallpaper-layer">
        <canvas v-if="state.visualStyle === 'wallpaper' && state.wallpaperCustom" v-show="!failed" ref="canvas" class="wall-canvas"></canvas>
      </div>
    </div>
    <AppearanceControls ref="panel" />
  </Teleport>
</template>
`,
    'src/components/YkSelect.vue': selectMenu,
    'src/components/AppearanceControls.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { contentWidthSlider, palettes, useAppearance } from '../composables/useAppearance'
import ChoiceGroup from './ChoiceGroup.vue'
import YkSelect from './YkSelect.vue'
import WallpaperSettings from './WallpaperSettings.vue'

const { state, tr, storageFailed } = useAppearance()
const fontOptions = computed(() => [
  ['sm', tr('小 (13px)', 'Small (13px)')],
  ['md', tr('标准 (14px)', 'Default (14px)')],
  ['lg', tr('偏大 (15px)', 'Large (15px)')],
  ['xl', tr('大 (16px)', 'Extra large (16px)')],
] as const)
const palette = computed(() => palettes.find(([id]) => id === state.value.palette)!)
const panel = ref<HTMLDialogElement>()
function open() {
  panel.value?.showModal()
  panel.value?.scrollTo(0, 0)
}
// 遮罩点击的事件目标同样是 dialog，需区分抽屉内部的留白。
function dismiss(event: MouseEvent) {
  if (panel.value && event.target === panel.value && event.clientX < panel.value.getBoundingClientRect().left)
    panel.value.close()
}
defineExpose({ open })
function choosePalette(id: typeof state.value.palette) {
  state.value.palette = id
  state.value.wallpaperExtracted = []
}
</script>
<template>
  <dialog
    ref="panel"
    id="appearance"
    class="drawer"
    aria-labelledby="appearance-title"
    @click="dismiss"
  >
    <div class="drawer-body">
      <header class="drawer-head">
        <h2 id="appearance-title" class="drawer-title">{{ tr('外观与语言', 'Appearance & language') }}</h2>
        <button
          class="icon-btn"
          autofocus
          :aria-label="tr('关闭', 'Close')"
          :data-hint="tr('关闭', 'Close')"
          @click="panel?.close()"
        >
          ×
        </button>
      </header>
      <p v-if="storageFailed" role="status" class="notice">
        {{
          tr(
            '本地存储不可用，更改仅在本次访问生效。',
            'Storage unavailable. Changes only apply to this visit.'
          )
        }}
      </p>
      <ChoiceGroup
        v-model="state.mode"
        :label="tr('模式', 'Mode')"
        :options="[
          ['light', tr('浅色', 'Light')],
          ['dark', tr('深色', 'Dark')],
          ['system', tr('跟随系统', 'System')],
        ]"
      />
      <section class="setting">
        <div class="setting-row">
          <h3 class="setting-name">{{ tr('配色', 'Palette') }}</h3>
          <span class="setting-value">{{
            state.visualStyle === 'wallpaper' && state.wallpaperExtracted.length
              ? tr('配图取色', 'Sampled')
              : tr(palette[1], palette[2])
          }}</span>
        </div>
        <div class="palette-grid">
          <button
            v-for="[id, zh, english] in palettes"
            :key="id"
            class="swatch"
            :data-palette="id"
            :data-hint="tr(zh, english)"
            :aria-label="tr(zh, english)"
            :aria-pressed="
              state.palette === id && !(state.visualStyle === 'wallpaper' && state.wallpaperExtracted.length)
            "
            @click="choosePalette(id)"
          ></button>
        </div>
      </section>
      <ChoiceGroup
        v-model="state.visualStyle"
        kind="atmosphere"
        :label="tr('视觉氛围', 'Atmosphere')"
        :options="[
          ['minimal', tr('简约', 'Minimal')],
          ['vibrant', tr('色彩', 'Vibrant')],
          ['wallpaper', tr('背景图', 'Wallpaper')],
        ]"
      />
      <WallpaperSettings v-if="state.visualStyle === 'wallpaper'" />
      <ChoiceGroup
        v-model="state.layout"
        kind="layout"
        :label="tr('导航布局', 'Navigation')"
        :options="[
          ['topnav', tr('顶部', 'Top')],
          ['sidebar', tr('侧栏', 'Sidebar')],
          ['rail', tr('图标栏', 'Rail')],
        ]"
      />
      <ChoiceGroup
        v-model="state.surface"
        kind="surface"
        :label="tr('表面材质', 'Surface')"
        :options="[
          ['flat', tr('平面', 'Flat')],
          ['elevated', tr('浮起', 'Raised')],
          ['glass', tr('磨砂', 'Glass')],
        ]"
      />
      <ChoiceGroup
        v-model="state.radius"
        kind="radius"
        :label="tr('圆角', 'Corners')"
        :options="[
          ['sharp', tr('利落', 'Sharp')],
          ['balanced', tr('均衡', 'Balanced')],
          ['soft', tr('柔和', 'Soft')],
        ]"
      />
      <div v-if="contentWidthSlider" class="content-width-setting">
        <label class="setting-row">
          <span class="setting-name">{{ tr('顶栏宽度', 'Header width') }}</span>
          <input
            v-model.number="state.headerWidthPct"
            type="range"
            min="60"
            max="100"
            step="1"
            :aria-label="tr('顶栏宽度百分比', 'Header width percentage')"
            :aria-valuetext="state.headerWidthPct + '%'"
          />
          <output class="readout">{{ state.headerWidthPct }}%</output>
        </label>
        <div class="content-width-snaps" role="group" :aria-label="tr('顶栏常用宽度', 'Header width presets')">
          <button v-for="n in [60, 75, 85, 100]" :key="'h' + n" type="button" class="content-width-snap"
            :aria-pressed="state.headerWidthPct === n" @click="state.headerWidthPct = n">{{ n }}%</button>
        </div>
        <label class="setting-row">
          <span class="setting-name">{{ tr('内容宽度', 'Content width') }}</span>
          <input
            v-model.number="state.contentWidthPct"
            type="range"
            min="60"
            max="100"
            step="1"
            :aria-label="tr('内容宽度百分比', 'Content width percentage')"
            :aria-valuetext="state.contentWidthPct + '%'"
          />
          <output class="readout">{{ state.contentWidthPct }}%</output>
        </label>
        <div class="content-width-snaps" role="group" :aria-label="tr('常用宽度', 'Width presets')">
          <button v-for="n in [60, 75, 85, 100]" :key="n" type="button" class="content-width-snap"
            :aria-pressed="state.contentWidthPct === n" @click="state.contentWidthPct = n">{{ n }}%</button>
        </div>
      </div>
      <ChoiceGroup
        v-else
        v-model="state.width"
        :label="tr('内容宽度', 'Width')"
        :options="[
          ['centered', tr('居中', 'Centered')],
          ['fluid', tr('流式', 'Fluid')],
        ]"
      />
      <div class="setting">
        <span class="setting-name">{{ tr('字号', 'Font size') }}</span>
        <YkSelect v-model="state.fontScale" :label="tr('字号', 'Font size')" :options="fontOptions" />
      </div>
      <ChoiceGroup
        v-model="state.density"
        :label="tr('密度', 'Density')"
        :options="[
          ['compact', tr('紧凑', 'Compact')],
          ['comfortable', tr('舒适', 'Comfort')],
          ['spacious', tr('宽松', 'Spacious')],
        ]"
      />
      <ChoiceGroup
        v-model="state.motion"
        :label="tr('动效', 'Motion')"
        :options="[
          ['spring', tr('弹簧', 'Spring')],
          ['subtle', tr('轻柔', 'Subtle')],
          ['reduced', tr('减弱', 'Reduced')],
        ]"
      />
      <div class="setting">
        <span class="setting-name">{{ tr('语言', 'Language') }}</span>
        <YkSelect v-model="state.lang" :label="tr('语言', 'Language')"
          :options="[['zh-CN', 'ZH · 简体中文'], ['en', 'EN · English']]" />
      </div>
    </div>
  </dialog>
</template>
`,
    'src/components/ChoiceGroup.vue': String.raw`<script setup lang="ts">
import { computed, useId } from 'vue'

const props = defineProps<{
  label: string
  kind?: 'layout' | 'surface' | 'radius' | 'atmosphere'
  options: readonly (readonly [string, string])[]
  modelValue: string
}>()
defineEmits<{ 'update:modelValue': [value: string] }>()
const selected = computed(() => props.options.findIndex(([id]) => id === props.modelValue))
const group = useId()
</script>
<template>
  <fieldset class="setting">
    <legend class="setting-name">{{ label }}</legend>
    <div :class="kind ? 'samples' : 'seg'" :style="{ '--count': options.length }">
      <span
        v-if="!kind"
        class="seg-thumb"
        :style="{ transform: 'translateX(' + selected * 100 + '%)' }"
      ></span>
      <label
        v-for="[id, text] in options"
        :key="id"
        class="choice"
        :class="{ 'is-selected': id === modelValue }"
      >
        <input
          class="sr"
          type="radio"
          :name="group"
          :value="id"
          :checked="id === modelValue"
          @change="$emit('update:modelValue', id)"
        />
        <span v-if="kind" :class="['preview', kind, id]" aria-hidden="true"></span>
        <span class="option-text">{{ text }}</span>
      </label>
    </div>
  </fieldset>
</template>
`,
    'src/components/WallpaperSettings.vue': String.raw`<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { bitmap, native, useAppearance, wallpapers, wallpaperUrl } from '../composables/useAppearance'
import ChoiceGroup from './ChoiceGroup.vue'

const { state, tr } = useAppearance()
const address = ref(/^https?:/.test(state.value.wallpaperCustom) ? state.value.wallpaperCustom : '')
const status = ref<'loading' | 'invalid' | 'cors' | 'done' | ''>('')
const file = ref<HTMLInputElement>()
let request = 0
watch(
  () => state.value.palette,
  () => {
    request++
    status.value = ''
  }
)

function choose(id: typeof state.value.wallpaperId, custom = '') {
  request++
  Object.assign(state.value, { wallpaperId: id, wallpaperCustom: custom, wallpaperExtracted: [] })
  address.value = /^https?:/.test(custom) ? custom : ''
  status.value = ''
}
function reset() {
  choose('mist')
  Object.assign(state.value, {
    wallpaperMode: 'full',
    wallpaperBlur: 6,
    wallpaperScrim: 35,
    wallpaperGlass: 78,
  })
}
async function load(source: string | File, extract = false) {
  const id = ++request
  status.value = 'loading'
  try {
    const img = await bitmap(source, extract)
    if (id !== request) return
    if (!extract && typeof source === 'string') return choose(state.value.wallpaperId, source)

    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
    canvas.width = extract ? 40 : Math.max(1, Math.round(img.width * scale))
    canvas.height = extract ? 40 : Math.max(1, Math.round(img.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    if (!extract) return choose(state.value.wallpaperId, canvas.toDataURL('image/jpeg', 0.84))

    // 以饱和度加权，分别提取画面上、下半部的代表色，避免白色高光冲淡主题。
    const pixels = ctx.getImageData(0, 0, 40, 40).data
    state.value.wallpaperExtracted = [0, 3200].map((start) => {
      let r = 0,
        g = 0,
        b = 0,
        total = 0
      for (let i = start; i < start + 3200; i += 4) {
        const red = pixels[i]!,
          green = pixels[i + 1]!,
          blue = pixels[i + 2]!
        const weight = 1 + Math.max(red, green, blue) - Math.min(red, green, blue)
        r += red * weight
        g += green * weight
        b += blue * weight
        total += weight
      }
      const factor = 175 / Math.max(1, r / total, g / total, b / total)
      return (
        '#' +
        [r, g, b]
          .map((c) =>
            Math.round((c / total) * factor)
              .toString(16)
              .padStart(2, '0')
          )
          .join('')
      )
    })
    status.value = 'done'
  } catch {
    if (id === request) status.value = extract ? 'cors' : 'invalid'
  }
}
function upload(image?: File) {
  request++
  if (file.value) file.value.value = ''
  if (!image || !image.type.startsWith('image/') || image.size > 16 * 1024 * 1024) {
    status.value = 'invalid'
    return
  }
  load(image)
}
function applyUrl() {
  request++
  const src = wallpaperUrl(address.value.trim())
  if (src) load(src)
  else status.value = 'invalid'
}
function extract() {
  const css = getComputedStyle(document.documentElement).getPropertyValue(
    '--yk-wall-image-' + state.value.wallpaperId
  )
  const source = state.value.wallpaperCustom || css.trim().replace(/^url\(["']?|["']?\)$/g, '')
  load(source, true)
}
const sliders = computed(
  () =>
    [
      ['wallpaperBlur', tr('模糊', 'Blur'), 0, 24, 'px'],
      ['wallpaperScrim', tr('蒙层', 'Scrim'), 10, 85, '%'],
      ['wallpaperGlass', tr('玻璃感', 'Glass'), 50, 95, '%'],
    ] as const
)
onBeforeUnmount(() => {
  request++
})
</script>

<template>
  <section class="wall-settings">
    <ChoiceGroup
      v-model="state.wallpaperMode"
      :label="tr('壁纸呈现', 'Wallpaper mode')"
      :options="[
        ['full', tr('全局雾化', 'Full glass')],
        ['hero', tr('顶部画卷', 'Hero banner')],
      ]"
    />
    <div class="wall-grid">
      <button
        v-for="[id, zh, english] in wallpapers"
        :key="id"
        class="wall-card"
        :aria-pressed="!state.wallpaperCustom && state.wallpaperId === id"
        @click="choose(id)"
      >
        <span class="wall-thumb" :style="{ backgroundImage: 'var(--yk-wall-image-' + id + ')' }"></span
        >{{ tr(zh, english) }}
      </button>
    </div>
    <input ref="file" type="file" hidden accept="image/*" @change="upload(file?.files?.[0])" />
    <button
      class="drop"
      @click="file?.click()"
      @dragover.prevent
      @drop.prevent="upload($event.dataTransfer?.files[0])"
    >
      {{ tr('上传或拖放图片 · 最大 16 MB', 'Upload or drop an image · 16 MB max') }}
    </button>
    <p v-if="native" class="notice">{{ tr('桌面窗口仅支持内置壁纸和本地图片。', 'Use a preset or local image in the desktop app.') }}</p>
    <form v-else class="setting-row" @submit.prevent="applyUrl">
      <input
        v-model="address"
        class="field"
        :aria-label="tr('图片链接', 'Image URL')"
        :placeholder="tr('图片链接', 'Image URL')"
      />
      <button class="btn btn-secondary" :disabled="!address.trim()">{{ tr('应用', 'Apply') }}</button>
    </form>
    <label v-for="[key, label, min, max, unit] in sliders" :key="key" class="setting-row">
      {{ label }}<input v-model.number="state[key]" type="range" :min="min" :max="max" :aria-label="label" />
      <output class="readout">{{ state[key] }}{{ unit }}</output>
    </label>
    <div class="setting-row">
      <button class="btn btn-secondary" :disabled="status === 'loading'" @click="extract">
        {{ tr('按配图取色', 'Sample colors') }}
      </button>
      <button class="text-btn" @click="reset">{{ tr('恢复默认', 'Reset wallpaper') }}</button>
    </div>
    <p v-if="status" role="status" class="notice">
      {{
        status === 'invalid'
          ? tr('图片无效或无法加载，请更换图片。', 'Image unavailable. Try another image.')
          : status === 'cors'
            ? tr('无法读取颜色，请改用本地图片。', 'Cannot sample this image. Try a local file.')
            : status === 'loading'
              ? tr('读取中…', 'Loading…')
              : tr('已应用配图颜色', 'Colors applied')
      }}
    </p>
  </section>
</template>
`,
    'src/appearance.css': String.raw`/* ---------- Base tokens ---------- */
:root,
[data-palette="obsidian-violet"] {
  --yk-primary: #6941FF; --yk-secondary: #06B6D4; --yk-accent: #22D3EE;
  --yk-canvas: #F8FAFC; --yk-surface: #FFFFFF; --yk-border: #E4E7F0; --yk-text: #1E1B4B; --yk-muted: #5B5675;
}
[data-palette="sky-mint"] { --yk-primary: #0D9488; --yk-secondary: #0284C7; --yk-accent: #38BDF8; --yk-canvas: #F3FBF9; --yk-surface: #FFFFFF; --yk-border: #D5EBE6; --yk-text: #134E4A; --yk-muted: #3F6F6A; }
[data-palette="morning-azure"] { --yk-primary: #2563EB; --yk-secondary: #10B981; --yk-accent: #60A5FA; --yk-canvas: #F3F7FF; --yk-surface: #FFFFFF; --yk-border: #D9E4FB; --yk-text: #1E3A8A; --yk-muted: #3B5B9A; }
[data-palette="sakura-mist"] { --yk-primary: #E11D74; --yk-secondary: #8B5CF6; --yk-accent: #F472B6; --yk-canvas: #FFF5F8; --yk-surface: #FFFFFF; --yk-border: #F6D5E3; --yk-text: #831843; --yk-muted: #9D4B6C; }
[data-palette="oat-paper"] { --yk-primary: #B45309; --yk-secondary: #0D9488; --yk-accent: #F59E0B; --yk-canvas: #FAF7F1; --yk-surface: #FFFCF7; --yk-border: #EADFCB; --yk-text: #431407; --yk-muted: #7C4A2D; }
[data-palette="lilac-cloud"] { --yk-primary: #8B5CF6; --yk-secondary: #06B6D4; --yk-accent: #C084FC; --yk-canvas: #F9F6FF; --yk-surface: #FFFFFF; --yk-border: #E7DDFB; --yk-text: #4C1D95; --yk-muted: #6D4BA8; }
[data-palette="matcha-sage"] { --yk-primary: #16A34A; --yk-secondary: #D97706; --yk-accent: #4ADE80; --yk-canvas: #F4FBF5; --yk-surface: #FFFFFF; --yk-border: #D7EEDD; --yk-text: #14532D; --yk-muted: #3F6B4E; }
[data-palette="peach-apricot"] { --yk-primary: #EA580C; --yk-secondary: #0D9488; --yk-accent: #FB923C; --yk-canvas: #FFF7F2; --yk-surface: #FFFFFF; --yk-border: #F6DDD0; --yk-text: #7C2D12; --yk-muted: #9A4E32; }
[data-palette="glacier-silver"] { --yk-primary: #475569; --yk-secondary: #0284C7; --yk-accent: #94A3B8; --yk-canvas: #F8FAFC; --yk-surface: #FFFFFF; --yk-border: #E2E8F0; --yk-text: #0F172A; --yk-muted: #475569; }
[data-palette="indigo-breeze"] { --yk-primary: #4F46E5; --yk-secondary: #10B981; --yk-accent: #818CF8; --yk-canvas: #F5F6FF; --yk-surface: #FFFFFF; --yk-border: #DDDFFB; --yk-text: #312E81; --yk-muted: #4C4A8A; }

html[data-mode="dark"][data-palette="obsidian-violet"] { --yk-primary: #8B74FF; --yk-secondary: #22D3EE; --yk-accent: #22D3EE; --yk-canvas: #0B0F1A; --yk-surface: #141A2A; --yk-border: #2A3348; --yk-text: #F4F7FF; --yk-muted: #A8B3C7; }
html[data-mode="dark"][data-palette="sky-mint"] { --yk-primary: #2DD4BF; --yk-secondary: #38BDF8; --yk-accent: #38BDF8; --yk-canvas: #0B0F1A; --yk-surface: #12202A; --yk-border: #243644; --yk-text: #F0FDFA; --yk-muted: #99C7C2; }
html[data-mode="dark"][data-palette="morning-azure"] { --yk-primary: #60A5FA; --yk-secondary: #34D399; --yk-accent: #93C5FD; --yk-canvas: #0B0F1A; --yk-surface: #141C2E; --yk-border: #2A3A58; --yk-text: #EFF6FF; --yk-muted: #A8C0E8; }
html[data-mode="dark"][data-palette="sakura-mist"] { --yk-primary: #F472B6; --yk-secondary: #8B5CF6; --yk-accent: #F9A8D4; --yk-canvas: #0B0F1A; --yk-surface: #22151F; --yk-border: #3D2A38; --yk-text: #FFF1F6; --yk-muted: #E0B4C6; }
html[data-mode="dark"][data-palette="oat-paper"] { --yk-primary: #F59E0B; --yk-secondary: #2DD4BF; --yk-accent: #FBBF24; --yk-canvas: #0B0F1A; --yk-surface: #1C1812; --yk-border: #3A3226; --yk-text: #FFFBEB; --yk-muted: #D6C3A1; }
html[data-mode="dark"][data-palette="lilac-cloud"] { --yk-primary: #C084FC; --yk-secondary: #22D3EE; --yk-accent: #DDD6FE; --yk-canvas: #0B0F1A; --yk-surface: #1A1628; --yk-border: #342C4A; --yk-text: #F5F3FF; --yk-muted: #C4B5E0; }
html[data-mode="dark"][data-palette="matcha-sage"] { --yk-primary: #4ADE80; --yk-secondary: #FBBF24; --yk-accent: #86EFAC; --yk-canvas: #0B0F1A; --yk-surface: #121F18; --yk-border: #274033; --yk-text: #F0FDF4; --yk-muted: #A7D4B5; }
html[data-mode="dark"][data-palette="peach-apricot"] { --yk-primary: #FB923C; --yk-secondary: #2DD4BF; --yk-accent: #FDBA74; --yk-canvas: #0B0F1A; --yk-surface: #221812; --yk-border: #3E2C22; --yk-text: #FFF7ED; --yk-muted: #E0B89A; }
html[data-mode="dark"][data-palette="glacier-silver"] { --yk-primary: #CBD5E1; --yk-secondary: #38BDF8; --yk-accent: #94A3B8; --yk-canvas: #0B0F1A; --yk-surface: #151B27; --yk-border: #2C3648; --yk-text: #F8FAFC; --yk-muted: #B6C2D2; }
html[data-mode="dark"][data-palette="indigo-breeze"] { --yk-primary: #818CF8; --yk-secondary: #34D399; --yk-accent: #A5B4FC; --yk-canvas: #0B0F1A; --yk-surface: #16182A; --yk-border: #2E3354; --yk-text: #EEF2FF; --yk-muted: #B4BBE0; }

:root {
  --yk-wall-image-mist: url("/wall-mist.svg");
  --yk-wall-image-prism: url("/wall-prism.svg");
  --yk-wall-image-warm: url("/wall-warm.svg");
  --yk-wall-image-deep: url("/wall-deep.svg");
}
html[data-wallpaper-id="mist"] { --yk-wall-active: var(--yk-wall-image-mist); }
html[data-wallpaper-id="prism"] { --yk-wall-active: var(--yk-wall-image-prism); }
html[data-wallpaper-id="warm"] { --yk-wall-active: var(--yk-wall-image-warm); }
html[data-wallpaper-id="deep"] { --yk-wall-active: var(--yk-wall-image-deep); }
:root {
  --ink: color-mix(in srgb, var(--yk-text) 52%, #101427);
  --muted: color-mix(in srgb, var(--yk-muted) 50%, #54596b);
  --surface: #fff;
  --line: color-mix(in srgb, var(--ink) 12%, transparent);
  --brand: color-mix(in srgb, var(--yk-primary) 76%, #171233);
  --fill: color-mix(in srgb, var(--yk-primary) 80%, #141735);
  --space: clamp(3rem, 6vw, 5rem);
  --radius: 10px;
  --duration: 260ms;
  --ease: cubic-bezier(0.22, 1, 0.36, 1);
  --shadow: 0 8px 22px -12px #18275936, 0 1px 2px #1827590d;
  --gutter: clamp(1.25rem, 5vw, 5rem);
  --yk-content: 1200px;
  --yk-wall-blur: 6px;
  --yk-glass: 0.78;
  --yk-scrim: 0.35;
  --paper: var(--yk-canvas);
  --panel: var(--surface);
  --lift: -2px;
  color-scheme: light;
}
html[data-mode='dark'] {
  color-scheme: dark;
  --ink: var(--yk-text);
  --muted: var(--yk-muted);
  --surface: var(--yk-surface);
  --brand: color-mix(in srgb, var(--yk-primary) 70%, white);
  --fill: color-mix(in srgb, var(--yk-primary) 58%, #191438);
  --paper: #0b0f1a;
}
html[data-visual-style='minimal'] {
  --paper: #f7f8fa;
  --ink: #181b26;
  --muted: #585e70;
}
html[data-mode='dark'][data-visual-style='minimal'] {
  --paper: #0b0f1a;
  --ink: #f1f3f7;
  --muted: #abb4c8;
}
html[data-visual-style='vibrant'] {
  --paper: color-mix(in srgb, var(--yk-primary) 2%, var(--yk-canvas));
}
html[data-radius='sharp'] {
  --radius: 4px;
}
html[data-radius='soft'] {
  --radius: 16px;
}
html[data-density='compact'] {
  --space: clamp(2rem, 4vw, 3.5rem);
}
html[data-density='spacious'] {
  --space: clamp(4rem, 8vw, 7rem);
}
html[data-font-scale='sm'] {
  font-size: 92%;
}
html[data-font-scale='lg'] {
  font-size: 108%;
}
html[data-font-scale='xl'] {
  font-size: 115%;
}
.content-width-snaps { display:flex; justify-content:flex-end; gap:6px; margin:-2px 0 8px; }
.content-width-snap {
  min-width:44px; height:26px; padding:0 8px; border:1px solid var(--line); border-radius:999px;
  background:var(--panel); color:var(--muted); font:inherit; font-size:.78rem; cursor:pointer;
}
.content-width-snap[aria-pressed='true'] { color:var(--brand); border-color:color-mix(in srgb, var(--yk-primary) 45%, var(--line)); background:var(--tint); }
html[data-width='fluid'] {
  --yk-content: 100%;
}
html[data-surface='flat'] {
  --shadow: none;
}
html[data-surface='glass'],
html[data-visual-style='wallpaper'][data-wallpaper-mode='full'] {
  --panel: color-mix(in srgb, var(--surface) calc(var(--yk-glass) * 100%), transparent);
  --frost: blur(18px) saturate(130%);
}
html[data-motion='subtle'] {
  --duration: 160ms;
  --ease: ease-out;
  --lift: -1px;
}
html[data-motion='reduced'] {
  --duration: 0ms;
  --lift: 0px;
}
@media (prefers-reduced-motion: reduce) {
  :root {
    --duration: 0ms !important;
    --lift: 0px !important;
  }
}
@media (prefers-reduced-transparency: reduce) {
  :root {
    --panel: var(--surface) !important;
  }
}
*,
*::before,
*::after {
  box-sizing: border-box;
}
body {
  margin: 0;
  background: var(--paper);
  color: var(--ink);
  font:
    1rem/1.65 -apple-system,
    BlinkMacSystemFont,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
  -webkit-font-smoothing: antialiased;
  overflow-wrap: anywhere;
}
a {
  color: inherit;
  text-decoration: none;
}
button,
input,
select {
  color: inherit;
  font: inherit;
}
button,
select,
input[type='range'] {
  cursor: pointer;
}
button {
  white-space: nowrap;
  flex-shrink: 0;
  background: none;
  border: 0;
  padding: 0;
}
button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
:focus-visible,
.choice:has(:focus-visible) {
  outline: 3px solid var(--brand);
  outline-offset: 3px;
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  overflow: hidden;
}
.bg-layers {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: -1;
}
[data-visual-style='vibrant'] .aurora-layer {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(
      70% 33rem at 20% -12%,
      color-mix(in srgb, var(--yk-primary) 15%, transparent),
      transparent
    ),
    radial-gradient(
      54% 34rem at 95% 0%,
      color-mix(in srgb, var(--yk-secondary) 14%, transparent),
      transparent
    );
}
[data-visual-style='wallpaper'] .wallpaper-layer {
  position: absolute;
  inset: -48px;
  background: var(--yk-wall-active, var(--yk-wall-image-mist)) center/cover;
  filter: blur(var(--yk-wall-blur));
}
[data-visual-style='wallpaper'] .bg-layers::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--paper);
  opacity: var(--yk-scrim);
}
[data-visual-style='wallpaper'][data-wallpaper-mode='hero'] .bg-layers {
  position: absolute;
  height: 24rem;
  mask-image: linear-gradient(#000 25%, transparent);
}
.btn,
.icon-btn,
.text-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
}
.btn,
.icon-btn,
.text-btn,
.choice,
.swatch,
.wall-card {
  transition:
    color var(--duration) var(--ease),
    background-color var(--duration) var(--ease),
    transform var(--duration) var(--ease),
    box-shadow var(--duration) var(--ease);
}
.btn {
  padding: 0.76rem 1.4rem;
  font-size: 0.96rem;
  line-height: 1.5;
  min-height: 2.9rem;
  font-weight: 600;
  border-radius: var(--radius);
  white-space: nowrap;
  flex-shrink: 0;
}
.btn-primary {
  color: white;
  background: var(--fill);
}
html:not([data-visual-style='minimal']) .btn-primary {
  background: linear-gradient(115deg, var(--fill), color-mix(in srgb, var(--fill) 86%, var(--yk-secondary)));
  box-shadow: 0 5px 14px -6px color-mix(in srgb, var(--fill) 55%, transparent);
}
.btn-secondary {
  background: var(--panel);
  border: 1px solid var(--line);
}
.btn:hover {
  transform: translateY(var(--lift));
  box-shadow: 0 5px 16px -6px var(--line);
}
@media (prefers-reduced-motion: no-preference) {
  html:not([data-motion='reduced']) :is(.btn, .icon-btn, .choice, .swatch):active {
    transform: scale(0.96);
  }
}
.icon-btn {
  height: 2.625rem;
  width: 2.625rem;
  flex: none;
  border-radius: var(--radius);
  font-size: 1.55rem;
  line-height: 1;
}
.icon-btn:hover {
  color: var(--brand);
  background: color-mix(in srgb, var(--yk-primary) 9%, transparent);
}
[data-hint] {
  position: relative;
}
[data-hint]::after {
  content: attr(data-hint);
  position: absolute;
  z-index: 9;
  top: calc(100% + 0.4rem);
  right: 0;
  font-size: 0.8rem;
  font-weight: 500;
  color: var(--brand);
  background: color-mix(in srgb, var(--surface) 94%, var(--yk-primary));
  box-shadow: var(--shadow);
  border-radius: 6px;
  line-height: 1.4;
  padding: 0.38rem 0.65rem;
  pointer-events: none;
  white-space: nowrap;
  opacity: 0;
  visibility: hidden;
}
[data-hint]:is(:hover, :focus-visible)::after {
  opacity: 1;
  visibility: visible;
  transition: opacity var(--duration) var(--ease) 0.3s;
}
/* 原生模态抽屉负责键盘焦点约束与 Escape。 */
html:has(.drawer[open]) {
  overflow: hidden;
}
.drawer {
  position: fixed;
  inset: 0 0 0 auto;
  margin: 0;
  width: min(100%, 27rem);
  max-width: 100%;
  height: 100dvh;
  max-height: 100dvh;
  border: 0;
  padding: 0;
  background: var(--surface);
  color: var(--ink);
  overscroll-behavior: contain;
  box-shadow: -24px 0 80px #11172b22;
  transform: translateX(100%);
  transition:
    transform var(--duration) var(--ease),
    display var(--duration) allow-discrete,
    overlay var(--duration) allow-discrete;
}
.drawer[open] {
  transform: translateX(0);
}
@starting-style {
  .drawer[open] {
    transform: translateX(100%);
  }
}
.drawer::backdrop {
  background: #10162742;
  backdrop-filter: blur(3px);
}
.drawer-body,
.wall-settings,
.setting {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 1.5rem;
  margin: 0;
  min-width: 0;
}
.drawer-body {
  min-height: 100%;
  --inset: clamp(1rem, 5vw, 1.75rem);
  padding: 0 var(--inset) calc(2rem + env(safe-area-inset-bottom));
}
.drawer-head,
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.7rem;
}
.drawer-head {
  position: sticky;
  margin-inline: calc(-1 * var(--inset));
  padding-inline: var(--inset);
  top: 0;
  z-index: 10;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
  padding-block: 1rem;
}
.drawer-title {
  margin: 0;
  font-size: 1.24rem;
}
.setting {
  padding: 0;
  border: 0;
  gap: 0.7rem;
}
.setting-name {
  padding: 0;
  margin: 0;
  font-size: 0.94rem;
  font-weight: 650;
}
legend.setting-name {
  margin-bottom: 0.65rem;
}
.setting-value,
.readout,
.notice,
.text-btn {
  font-size: 0.85rem;
  color: var(--muted);
}
.readout {
  min-width: 3rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.notice {
  margin: 0;
  color: var(--brand);
}
.seg,
.samples,
.palette-grid,
.wall-grid {
  display: grid;
  grid-template-columns: repeat(var(--count, 3), minmax(0, 1fr));
  gap: 0.65rem;
}
.seg,
.preview,
.drop {
  background: color-mix(in srgb, var(--ink) 6%, var(--surface));
  border-radius: 0.75rem;
}
.seg {
  position: relative;
  padding: 4px;
  gap: 0;
}
.seg-thumb {
  position: absolute;
  inset: 4px auto 4px 4px;
  width: calc((100% - 8px) / var(--count));
  border-radius: 0.55rem;
  background: var(--surface);
  box-shadow: 0 1px 5px #10133120;
  transition: transform var(--duration) var(--ease);
}
.choice,
.wall-card {
  position: relative;
  display: grid;
  gap: 0.38rem;
  align-items: center;
  cursor: pointer;
  text-align: center;
  color: var(--muted);
  font-size: 0.83rem;
  line-height: 1.35;
  border-radius: 0.6rem;
}
.seg .choice {
  min-height: 2.2rem;
}
.choice:hover,
.choice.is-selected,
.wall-card[aria-pressed='true'] {
  color: var(--brand);
  font-weight: 620;
}
.preview,
.wall-thumb {
  position: relative;
  display: block;
  height: 3.45rem;
  box-shadow: inset 0 0 0 1px var(--line);
  border-radius: 0.55rem;
}
.is-selected .preview,
.wall-card[aria-pressed='true'] .wall-thumb {
  outline: 2px solid var(--yk-primary);
  outline-offset: 1px;
}
.preview::before,
.preview::after {
  content: '';
  position: absolute;
  display: block;
}
.atmosphere.minimal {
  background: #e6e9ef;
}
.atmosphere.vibrant {
  background:
    radial-gradient(ellipse at 10% -25%, var(--yk-primary), transparent 80%),
    radial-gradient(ellipse at 90% -5%, var(--yk-accent), transparent 80%), #f4f7ff;
}
.atmosphere.wallpaper,
.surface.glass {
  background: var(--yk-wall-image-deep) center/cover;
}
.atmosphere::before,
.surface::before {
  inset: 24% 20%;
  background: white;
  border-radius: 5px;
  box-shadow: 0 2px 6px #17234517;
}
.atmosphere::after {
  inset: 41% 42% auto 29%;
  height: 3px;
  background: #b1b8c8;
  box-shadow: 0 6px #cad0df;
  border-radius: 3px;
}
.atmosphere.wallpaper::before,
.surface.glass::before {
  background: #ffffff52;
  backdrop-filter: blur(4px);
  border: 1px solid #fff9;
}
.surface.flat::before {
  box-shadow: none;
  border: 1px solid #a8acb6;
}
.surface.elevated::before {
  box-shadow: 0 5px 10px #141f4145;
}
.layout::before {
  inset: 17% 18%;
  background:
    linear-gradient(90deg, #c3c9d7 37%, transparent 37% 45%, #dde2ec 45%) center bottom/100% 62% no-repeat,
    linear-gradient(var(--brand) 24%, white 24%);
  border-radius: 3px;
}
.layout.sidebar::before,
.layout.rail::before {
  background:
    linear-gradient(90deg, var(--brand) var(--bar, 29%), transparent var(--bar, 29%)),
    linear-gradient(#ccd2df 0 24%, white 24% 38%, #d9dfeb 38%);
}
.layout.rail {
  --bar: 12%;
}
.radius::before {
  inset: 25% 25% 0;
  border: solid var(--brand);
  border-width: 3px 0 0 3px;
  border-top-left-radius: 10px;
}
.radius.sharp::before {
  border-radius: 4px 0 0;
}
.radius.soft::before {
  border-radius: 16px 0 0;
}
.palette-grid {
  --count: 10;
  gap: 0.36rem;
}
.swatch {
  aspect-ratio: 1;
  width: 100%;
  border-radius: 50%;
  background: linear-gradient(132deg, var(--yk-primary) 56%, var(--yk-secondary) 57%);
  border: 2px solid var(--surface);
}
.swatch[aria-pressed='true'] {
  box-shadow: 0 0 0 1.6px var(--yk-primary);
}
.swatch:nth-child(-n + 5)::after {
  left: 0;
  right: auto;
}
.swatch:hover {
  transform: translateY(var(--lift));
}
.wall-settings {
  gap: 1rem;
}
.wall-grid {
  --count: 4;
}
.wall-thumb {
  background-size: cover;
}
.drop,
.field {
  padding: 0.6rem 0.8rem;
  font-size: 0.88rem;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
}
.drop {
  border-style: dashed;
  color: var(--brand);
  white-space: normal;
}
.setting-row .btn {
  padding: 0.6rem 0.8rem;
  font-size: 0.85rem;
  min-height: 2.5rem;
}
.field,
input[type='range'] {
  min-width: 0;
  flex: 1 1 auto;
  accent-color: var(--brand);
  margin: 0;
}
input[type='range'] {
  height: 1.55rem;
}
@media (max-width: 365px) {
  .palette-grid {
    --count: 5;
  }
  .swatch {
    width: 2rem;
  }
  .choice,
  .wall-card {
    font-size: 0.76rem;
  }
}

.appearance-btn { border: 1px solid var(--line); background: var(--panel); }
.wall-canvas { width: 100%; height: 100%; object-fit: cover; }
`,
    'public/wall-mist.svg': String.raw`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EAF1F8"/><stop offset=".55" stop-color="#F6F1EC"/><stop offset="1" stop-color="#E9EEF3"/></linearGradient><radialGradient id="sun" cx=".72" cy=".26" r=".28"><stop offset="0" stop-color="#FFF6E6" stop-opacity=".95"/><stop offset="1" stop-color="#FFF6E6" stop-opacity="0"/></radialGradient><linearGradient id="fog" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="1" stop-color="#FFFFFF" stop-opacity=".75"/></linearGradient></defs><rect width="1600" height="1000" fill="url(#sky)"/><rect width="1600" height="1000" fill="url(#sun)"/><path d="M0 520 L180 400 L320 470 L470 330 L640 450 L800 360 L960 470 L1130 340 L1300 440 L1460 380 L1600 450 L1600 1000 L0 1000Z" fill="#C9D6E5"/><rect y="420" width="1600" height="260" fill="url(#fog)"/><path d="M0 640 L220 520 L380 600 L560 470 L760 600 L930 520 L1120 610 L1300 500 L1480 590 L1600 540 L1600 1000 L0 1000Z" fill="#A9BDD2"/><rect y="560" width="1600" height="240" fill="url(#fog)"/><path d="M0 760 L260 650 L420 720 L640 610 L860 730 L1060 660 L1280 740 L1470 660 L1600 710 L1600 1000 L0 1000Z" fill="#8AA3BE"/><rect y="700" width="1600" height="300" fill="url(#fog)"/><path d="M0 880 L300 800 L520 860 L780 780 L1040 870 L1300 800 L1600 860 L1600 1000 L0 1000Z" fill="#6F8AA8" opacity=".85"/></svg>
`,
    'public/wall-prism.svg': String.raw`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F7F5FF"/><stop offset=".5" stop-color="#F3FAFF"/><stop offset="1" stop-color="#FFF6FB"/></linearGradient><linearGradient id="r1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#A78BFA" stop-opacity="0"/><stop offset=".35" stop-color="#8B7CFF" stop-opacity=".75"/><stop offset=".7" stop-color="#22D3EE" stop-opacity=".7"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></linearGradient><linearGradient id="r2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F9A8D4" stop-opacity="0"/><stop offset=".4" stop-color="#F0ABFC" stop-opacity=".65"/><stop offset=".75" stop-color="#93C5FD" stop-opacity=".7"/><stop offset="1" stop-color="#93C5FD" stop-opacity="0"/></linearGradient><linearGradient id="r3" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6EE7B7" stop-opacity="0"/><stop offset=".5" stop-color="#67E8F9" stop-opacity=".55"/><stop offset="1" stop-color="#C4B5FD" stop-opacity="0"/></linearGradient><filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="38"/></filter></defs><rect width="1600" height="1000" fill="url(#bg)"/><g filter="url(#b)"><path d="M-100 260 C 300 80, 620 420, 980 220 S 1500 120, 1720 300 L1720 470 C 1400 330, 1180 520, 900 420 S 320 300, -100 470Z" fill="url(#r1)"/><path d="M-100 520 C 260 380, 700 700, 1040 500 S 1480 420, 1720 560 L1720 720 C 1380 600, 1100 800, 820 680 S 260 600, -100 740Z" fill="url(#r2)"/><path d="M-100 760 C 380 640, 760 900, 1120 740 S 1520 700, 1720 800 L1720 940 C 1300 860, 900 1000, 520 900 S 120 880, -100 960Z" fill="url(#r3)"/></g></svg>
`,
    'public/wall-warm.svg': String.raw`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FBF6EE"/><stop offset="1" stop-color="#F1E6D6"/></linearGradient><linearGradient id="light" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF3DC" stop-opacity=".95"/><stop offset="1" stop-color="#FFE2B8" stop-opacity=".35"/></linearGradient><linearGradient id="shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#B98A5A" stop-opacity=".28"/><stop offset="1" stop-color="#B98A5A" stop-opacity="0"/></linearGradient><radialGradient id="glow" cx=".2" cy=".1" r=".7"><stop offset="0" stop-color="#FFF8EA"/><stop offset="1" stop-color="#FFF8EA" stop-opacity="0"/></radialGradient><filter id="sb" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter></defs><rect width="1600" height="1000" fill="url(#paper)"/><rect width="1600" height="1000" fill="url(#glow)"/><g filter="url(#sb)"><polygon points="120,-80 760,-80 1180,1080 540,1080" fill="url(#light)"/><polygon points="760,-80 860,-80 1280,1080 1180,1080" fill="url(#shade)"/><polygon points="900,-80 1500,-80 1700,420 1180,300" fill="#FFFFFF" opacity=".45"/><rect x="1180" y="520" width="520" height="560" fill="#E8D3B8" opacity=".45"/></g><circle cx="1320" cy="250" r="150" fill="#F3D7B5" opacity=".35"/></svg>
`,
    'public/wall-deep.svg': String.raw`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"><defs><radialGradient id="sea" cx=".5" cy=".35" r=".9"><stop offset="0" stop-color="#1B2A5A"/><stop offset=".55" stop-color="#0E1836"/><stop offset="1" stop-color="#070B1C"/></radialGradient><radialGradient id="c1" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#22D3EE" stop-opacity=".55"/><stop offset="1" stop-color="#22D3EE" stop-opacity="0"/></radialGradient><radialGradient id="c2" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#7C6CFF" stop-opacity=".6"/><stop offset="1" stop-color="#7C6CFF" stop-opacity="0"/></radialGradient><radialGradient id="c3" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#3B82F6" stop-opacity=".45"/><stop offset="1" stop-color="#3B82F6" stop-opacity="0"/></radialGradient><filter id="nb" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="30"/></filter></defs><rect width="1600" height="1000" fill="url(#sea)"/><g filter="url(#nb)"><ellipse cx="420" cy="300" rx="520" ry="300" fill="url(#c2)"/><ellipse cx="1180" cy="620" rx="560" ry="320" fill="url(#c1)"/><ellipse cx="900" cy="180" rx="420" ry="220" fill="url(#c3)"/></g><g fill="#E0F2FE"><circle cx="180" cy="160" r="1.6" opacity=".8"/><circle cx="520" cy="220" r="1.8" opacity=".75"/><circle cx="1240" cy="260" r="1.9" opacity=".8"/><circle cx="980" cy="820" r="1.7" opacity=".7"/></g></svg>
`,
  };
}
