import { spaAppearance } from './spa-appearance.js';

export const files: Record<string, string> = {
  ...spaAppearance('topnav'),
  "src/template-config.json": "{\n  \"name\": $M{app.name},\n  \"startsAt\": $M{event.startsAt},\n  \"registrationUrl\": $M{registration.url},\n  \"description\": $M{event.description}\n}\n",
  "src/event.ts": "export function eventDate(value: string): string | null {\n  // Require an ISO timestamp with a timezone so visitors see the same instant.\n  if (!/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(?::\\d{2})?(?:Z|[+-]\\d{2}:\\d{2})$/.test(value)) return null\n  const [year, month, day] = value.slice(0, 10).split('-').map(Number)\n  if (!year || !month || !day || month > 12 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null\n  const date = new Date(value)\n  return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN') : null\n}\nexport function registrationLink(value: string): string | null {\n  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null }\n  catch { return null }\n}\n",
  'src/festival.ts': String.raw`import { computed, ref, watch } from 'vue'
import { useAppearance } from './composables/useAppearance'
import { eventDate, registrationLink } from './event'
import config from './template-config.json'

const { state, tr } = useAppearance()
export const title = computed(() => config.name === '灵感设计节' ? tr(config.name, 'Inspiration Fest') : config.name)
export const description = computed(() =>
  config.description === '从字体、交互到城市空间，和一线创作者一起，重新发现日常里的设计。'
    ? tr(config.description, 'Explore type, interaction and urban spaces with the people designing our everyday lives.')
    : config.description
)
export const venue = computed(() => tr('上海 · 西岸艺术中心', 'West Bund Art Center, Shanghai'))
export const official = registrationLink(config.registrationUrl)
export const start = eventDate(config.startsAt) ? new Date(config.startsAt) : null
export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
// 所有会场以同一时刻为基准，跨午夜时补上当地日期。
function at(minutes: number) {
  return new Date((start?.getTime() ?? 0) + minutes * 60000)
}
export function date(minutes = 0) {
  return start ? at(minutes).toLocaleDateString(state.value.lang, {
    month: 'short', day: 'numeric',
  }) : tr('日期待定', 'Date TBA')
}
export function time(minutes: number, base = 0) {
  if (!start) return tr('待定', 'TBD')
  const prefix = at(minutes).toDateString() === at(base).toDateString() ? '' : date(minutes) + ' '
  return prefix + at(minutes).toLocaleTimeString(state.value.lang, {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
}

export const tiers = computed(() => [
  { id: 'early', name: tr('早鸟票', 'Early Bird'), price: 180, quota: 4, seats: 1,
    perks: tr('双日通行 · 限量纪念海报', 'Two-day entry · Limited poster') },
  { id: 'standard', name: tr('标准票', 'Standard'), price: 260, quota: 80, seats: 1,
    perks: tr('双日通行 · 讲座回放 · 设计手册', 'Two-day entry · Replays · Design guide') },
  { id: 'vip', name: tr('贵宾票', 'VIP'), price: 580, quota: 12, seats: 1,
    perks: tr('标准权益 · 前排座位 · 嘉宾午餐', 'Standard perks · Front row · Speaker lunch') },
  { id: 'team', name: tr('团队票', 'Team Pass'), price: 1100, quota: 6, seats: 5,
    perks: tr('5 人标准权益 · 团队合影 · 同时入场', 'Standard perks for 5 · Group photo · Enter together') },
] as const)
export type Tier = typeof tiers.value[number]
export interface Pass {
  code: string
  tier: Tier['id']
  name: string
  paid: number
  status: 'ready' | 'used' | 'refunded'
}
interface FestivalData {
  saved: string[]
  passes: Pass[]
  referral: string
  invites: number
  claimed: number[]
}

export function uniqueCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
}
const key = 'fest:v1:' + JSON.stringify([config.name, config.startsAt])
export const storageError = ref(false)
function restore(): FestivalData {
  try {
    const raw = localStorage.getItem(key)
    if (raw) {
      const data: FestivalData = JSON.parse(raw)
      if (Array.isArray(data.saved) && data.saved.every(id => typeof id === 'string') &&
        Array.isArray(data.passes) && data.passes.every(p => p && typeof p.name === 'string' &&
          typeof p.code === 'string' && tiers.value.some(t => t.id === p.tier) &&
          Number.isInteger(p.paid) && p.paid >= 0 && ['ready', 'used', 'refunded'].includes(p.status)) &&
        typeof data.referral === 'string' && Number.isSafeInteger(data.invites) && data.invites >= 0 &&
        Array.isArray(data.claimed) && data.claimed.every(n => [1, 3, 5].includes(n) && n <= data.invites)) return data
      storageError.value = true
    }
  } catch { storageError.value = true }
  return { saved: [], passes: [], referral: 'DF-' + uniqueCode().slice(0, 8), invites: 0, claimed: [] }
}

export const festival = ref(restore())
watch(festival, data => {
  try {
    localStorage.setItem(key, JSON.stringify(data))
  } catch { storageError.value = true }
}, { deep: true, immediate: true })

// 每张团队票占五席。仅从未退款票据推导库存，核销不释放名额。
export const stock = computed(() => tiers.value.map(tier => ({
  ...tier,
  left: Math.max(0, tier.quota - festival.value.passes.filter(p => p.tier === tier.id && p.status !== 'refunded').length),
})))
export const available = computed(() => stock.value.reduce((n, t) => n + t.left * t.seats, 0))
export const capacity = tiers.value.reduce((n, t) => n + t.quota * t.seats, 0)
export const activeCount = computed(() => festival.value.passes.filter(p => p.status !== 'refunded').length)
export function money(cents: number) {
  return '¥' + (cents / 100).toFixed(cents % 100 ? 2 : 0)
}
`,
  'src/components/FestSheet.vue': String.raw`<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import { useReducedMotion } from '../composables/useReducedMotion'
import { storageError } from '../festival'

const props = defineProps<{ title: string; screen?: string | number }>()
const emit = defineEmits<{ close: [] }>()
const { tr, state } = useAppearance()
const reduced = useReducedMotion()
const id = useId()
const dialog = ref<HTMLDialogElement>()
const body = ref<HTMLElement>()
const heading = ref<HTMLElement>()
let drag: { id: number; origin: number; y: number; time: number; velocity: number } | undefined
let slide: Animation | undefined
let closing = false

function reset() {
  body.value?.scrollTo(0, 0)
  heading.value?.focus({ preventScroll: true })
}
function settle(from: string, dismiss = false) {
  const sheet = dialog.value!
  sheet.style.removeProperty('transform')
  closing = dismiss
  if (reduced.value) {
    if (dismiss) emit('close')
    return
  }
  slide = sheet.animate(
    [{ transform: from }, { transform: dismiss ? 'translateY(100%)' : 'translateY(0)' }],
    {
      duration: state.value.motion === 'subtle' ? 170 : dismiss ? 230 : 400,
      easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
      fill: dismiss ? 'forwards' : 'none',
    },
  )
  slide.onfinish = () => {
    slide = undefined
    if (dismiss) emit('close')
  }
}

// 只从手柄接管指针，正文保留原生滚动、输入焦点与文本选择。
function begin(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || drag || closing) return
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  slide?.cancel()
  drag = { id: event.pointerId, origin: event.clientY, y: event.clientY, time: event.timeStamp, velocity: 0 }
}
function move(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  const dt = event.timeStamp - drag.time
  if (dt > 0) {
    drag.velocity = (event.clientY - drag.y) / dt
    drag.y = event.clientY
    drag.time = event.timeStamp
  }
  if (reduced.value) return
  const dy = event.clientY - drag.origin
  const offset = dy >= 0 ? dy : -Math.min(24, Math.sqrt(-dy) * 2)
  dialog.value!.style.transform = 'translate3d(0,' + offset + 'px,0)'
}
function release(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  const sheet = dialog.value!
  const distance = event.clientY - drag.origin
  // 停住后松手不算甩动。系统中断或丢失捕获时始终回位。
  const flick = distance > 32 && event.timeStamp - drag.time < 90 && drag.velocity > .8
  const dismiss = event.type === 'pointerup' && (distance > sheet.offsetHeight * .27 || flick)
  drag = undefined
  settle(sheet.style.transform || 'none', dismiss)
}
watch(reduced, value => {
  if (!value) return
  slide?.cancel()
  dialog.value?.style.removeProperty('transform')
  if (closing) emit('close')
})
onMounted(() => {
  dialog.value?.showModal()
  reset()
  settle('translateY(100%)')
})
watch(() => props.screen, reset, { flush: 'post' })
onBeforeUnmount(() => {
  slide?.cancel()
  dialog.value?.close()
})
</script>

<template>
  <dialog ref="dialog" class="fest-sheet" :aria-labelledby="id" @cancel.prevent="emit('close')" @click.self="emit('close')">
    <div class="fest-handle" aria-hidden="true" @pointerdown.prevent="begin" @pointermove="move"
      @pointerup="release" @pointercancel="release" @lostpointercapture="release"></div>
    <header class="fest-sheet-head drawer-head">
      <h2 :id="id" ref="heading" class="fest-sub" tabindex="-1">{{ title }}</h2>
      <button type="button" class="icon-btn" :aria-label="tr('关闭', 'Close')" @click="emit('close')">×</button>
    </header>
    <div ref="body" class="fest-sheet-body">
      <p v-if="storageError" role="alert" class="fest-error">{{ tr('本地存储异常，记录可能丢失。', 'Local storage issue. Changes may be lost.') }}</p>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
.fest-sheet[open] {
  --inset: clamp(1rem, 5vw, 1.5rem);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.fest-handle {
  display: grid;
  place-items: center;
  flex: 0 0 30px;
  touch-action: none;
  cursor: grab;
  -webkit-user-select: none;
  user-select: none;
}
.fest-handle:active { cursor: grabbing; }
.fest-handle::before {
  content: '';
  width: 46px;
  height: 5px;
  border-radius: 5px;
  background: color-mix(in srgb, var(--muted) 46%, transparent);
}
.fest-sheet-head {
  flex: none;
  max-height: 25dvh;
  overflow-y: auto;
  margin-inline: 0;
  padding-top: 4px;
}
.fest-sheet-body {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-top: 1rem;
  scroll-padding-block: 1rem;
}
</style>
`,
  'src/components/CodeArt.vue': String.raw`<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ code: string }>()
// 仅用于演示。用票号生成固定点阵，并为三个定位图案预留静区。
const modules = computed(() => {
  let seed = 2166136261
  for (const char of props.code) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  let path = ''
  for (let y = 0; y < 25; y++) {
    for (let x = 0; x < 25; x++) {
      if ((x < 8 && (y < 8 || y > 16)) || (x > 16 && y < 8)) continue
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      if (seed >>> 31) path += 'M' + x + ' ' + y + 'h1v1h-1z'
    }
  }
  return path
})
</script>

<template>
  <svg class="fest-code" viewBox="-2 -2 29 29" aria-hidden="true" fill="#121429" shape-rendering="crispEdges">
    <rect x="-2" y="-2" width="29" height="29" fill="white"/>
    <path :d="modules"/>
    <path v-for="xy in ['0 0','18 0','0 18']" :key="xy" :transform="'translate(' + xy + ')'"
      fill-rule="evenodd" d="M0 0h7v7H0zM1 1h5v5H1zM2 2h3v3H2z"/>
  </svg>
</template>
`,
  'src/App.vue': String.raw`<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import AppearanceButton from './components/AppearanceButton.vue'
import FestivalArt from './components/FestivalArt.vue'
import Programme from './components/Programme.vue'
import TicketFlow from './components/TicketFlow.vue'
import Invitation from './components/Invitation.vue'
import { useAppearance, useAppearanceRuntime } from './composables/useAppearance'
import { activeCount, available, capacity, date, description, festival, official, start, stock, storageError, time, title, venue } from './festival'
import { sections, useFestivalScroll } from './composables/useFestivalScroll'
import './style.css'
import './event.css'

useAppearanceRuntime()
const { state, tr, en } = useAppearance()
watchEffect(() => { document.title = title.value })
const programme = ref<InstanceType<typeof Programme>>()
const tickets = ref<'buy' | 'wallet'>()
const from = computed(() => stock.value.find(t => t.left)?.price)
const { nav, active, pastHero, reveal } = useFestivalScroll()
const labels = computed(() => ({
  home: tr('首页', 'Home'), agenda: tr('日程', 'Agenda'),
  speakers: tr('嘉宾', 'Speakers'), invite: tr('邀请', 'Invite'),
}))
const now = ref(Date.now())
let timer: number | undefined
onMounted(() => {
  const target = start?.getTime()
  if (target && target > now.value) {
    timer = window.setInterval(() => {
      now.value = Date.now()
      if (now.value >= target) window.clearInterval(timer)
    }, 1000)
  }
})
onBeforeUnmount(() => {
  window.clearInterval(timer)
})
const countdown = computed(() => {
  const s = Math.ceil(((start?.getTime() ?? 0) - now.value) / 1000)
  if (s <= 0) return null
  return [
    [Math.floor(s / 86400), tr('天', 'Days')],
    [Math.floor(s / 3600) % 24, tr('时', 'Hrs')],
    [Math.floor(s / 60) % 60, tr('分', 'Min')],
    [s % 60, tr('秒', 'Sec')],
  ] as const
})
</script>

<template>
  <div class="fest">
    <header class="fest-head">
      <div class="fest-bar">
        <div class="fest-brand" :aria-label="tr('设计现场', 'Design Live')">
          <svg class="fest-logo" aria-hidden="true" viewBox="-20 -20 40 40">
            <ellipse v-for="n in 8" :key="n" rx="4.4" ry="9" cy="-10" :transform="'rotate(' + n * 45 + ')'" fill="currentColor"/>
          </svg>
          <span class="fest-wordmark">{{ tr('设计现场', 'Design Live') }}</span>
        </div>
        <button class="fest-lang" :aria-label="tr('切换为英文', 'Switch to Chinese')" @click="state.lang = en ? 'zh-CN' : 'en'">
          {{ tr('EN', '中') }}
        </button>
        <AppearanceButton />
      </div>
    </header>
    <nav ref="nav" class="fest-nav" :aria-label="tr('活动导航', 'Event sections')">
      <div class="fest-segments">
        <span class="fest-indicator" aria-hidden="true" :style="{ transform: 'translateX(' + sections.indexOf(active) * 100 + '%)' }"></span>
        <button v-for="section in sections" :key="section" class="fest-tab"
          :aria-current="active === section ? 'location' : undefined"
          :aria-controls="'fest-' + section" @click="reveal(section)">{{ labels[section] }}</button>
      </div>
    </nav>
    <main class="fest-content">
      <section id="fest-home" class="fest-hero fest-anchor" tabindex="-1">
        <div class="fest-glow" aria-hidden="true"></div>
        <div class="fest-copy">
          <div class="fest-kicker fest-edition">{{ tr('设计节', 'Design Fest') }} <span v-if="start">/ &nbsp;{{ start.getFullYear() }}</span></div>
          <h1 class="fest-title">{{ title }}</h1>
          <p class="fest-intro">{{ description }}</p>
          <div class="fest-meta">
            <span class="fest-info">
              <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/>
              </svg>
              {{ start ? date() + ' – ' + date(1440) + ' · ' + time(0) + tr(' 开场', ' start') : tr('活动时间待确认', 'Date to be announced') }}
            </span>
            <span class="fest-info">
              <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>
              </svg>
              {{ venue }}
            </span>
          </div>
          <div class="fest-actions">
            <button class="btn btn-primary fest-hero-buy" :disabled="!available" @click="tickets = 'buy'">
              {{ available ? tr('立即购票', 'Buy tickets') : tr('已售罄', 'Sold out') }}
            </button>
            <button class="btn btn-secondary" @click="reveal('agenda', true)">
              {{ tr('查看日程', 'Agenda') }} ↓
            </button>
            <button class="btn btn-primary fest-hero-invite" @click="reveal('invite', true)">
              {{ tr('邀请好友', 'Invite') }} ↗
            </button>
          </div>
        </div>
        <FestivalArt />
      </section>

      <section class="fest-strip fest-card fest-anchor">
        <div v-if="countdown" class="fest-clock" role="timer" :aria-label="tr('距开场', 'Starts in')">
          <span v-for="([value, unit], i) in countdown" :key="unit" class="fest-digit">
            <span v-if="i" aria-hidden="true" class="fest-separator">:</span>
            <strong :key="value" class="fest-number fest-tick">{{ String(value).padStart(2, '0') }}</strong> {{ unit }}
          </span>
        </div>
        <strong v-else>{{ start ? tr('活动已开场', 'The event has started') : tr('开场倒计时待定', 'Countdown pending') }}</strong>
        <div class="fest-stock">
          <div class="fest-row">
            <strong :key="available" class="fest-tick">{{ available ? tr('剩余 ', '') + available + tr(' 席', ' seats left') : tr('已售罄', 'Sold out') }}</strong>
            <span class="fest-note">{{ tr('共 ', '') + capacity + tr(' 席', ' seats total') }}</span>
          </div>
          <div class="fest-meter"><div class="fest-fill" :style="{ width: available / capacity * 100 + '%' }"></div></div>
        </div>
      </section>

      <p v-if="storageError" class="fest-error" role="alert">{{ tr('本地存储异常，记录可能丢失。', 'Local storage issue. Changes may be lost.') }}</p>
      <Programme ref="programme"><Invitation /></Programme>
    </main>
    <footer class="fest-footer">
      <a v-if="official" class="fest-link" :href="official" target="_blank" rel="noopener noreferrer">{{ tr('前往正式报名页面', 'Official registration') }} ↗</a>
      <p v-else class="fest-note">{{ tr('报名链接暂不可用，请联系主办方。', 'Registration unavailable. Contact the organizer.') }}</p>
      <span class="fest-note">{{ tr('设计现场', 'Design Live') }} · {{ title }}</span>
    </footer>
    <nav class="fest-dock" :class="{ 'is-visible': pastHero }" :aria-label="tr('活动快捷入口', 'Festival shortcuts')">
      <div class="fest-dock-inner">
        <button class="fest-shortcut" @click="programme?.openSaved()">
          <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z"/></svg>
          {{ tr('我的日程', 'My schedule') }}
          <span v-if="festival.saved.length" :key="festival.saved.length" class="fest-count fest-tick">{{ festival.saved.length }}</span>
        </button>
        <button class="fest-shortcut" @click="tickets = 'wallet'">
          <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5h20v4a3 3 0 0 0 0 6v4H2v-4a3 3 0 0 0 0-6zM15 5v2m0 4v2m0 4v2"/></svg>
          {{ tr('我的票夹', 'My tickets') }}
          <span v-if="activeCount" :key="activeCount" class="fest-count fest-tick">{{ activeCount }}</span>
        </button>
        <span v-if="from" class="fest-price">{{ tr('', 'From ') }}<strong :key="from" class="fest-from fest-tick">¥{{ from }}</strong>{{ tr(' 起', '') }}</span>
        <button class="btn btn-primary fest-buy" :disabled="!available" @click="tickets = 'buy'">
          {{ available ? tr('立即购票', 'Buy tickets') : tr('已售罄', 'Sold out') }}
        </button>
        <button v-if="pastHero" class="icon-btn fest-up" :aria-label="tr('回到顶部', 'Back to top')" @click="reveal('home', true)">
          <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>
        </button>
      </div>
    </nav>
    <TicketFlow v-if="tickets" :initial="tickets" @close="tickets = undefined"/>
  </div>
</template>
`,
  'src/components/Programme.vue': String.raw`<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import { date, festival, start, time, zone } from '../festival'
import SpeakerRail from './SpeakerRail.vue'
import FestSheet from './FestSheet.vue'

const { tr } = useAppearance()
const savedOpen = ref(false)
const day = ref(1)
const track = ref('all')
const speaker = ref<string>()
const detail = ref<string>()
const pending = ref<string>()
defineExpose({ openSaved: () => { savedOpen.value = true } })

const tracks = computed(() => ({
  main: tr('主舞台', 'Main Stage'), engineering: tr('工程', 'Engineering'),
  design: tr('设计', 'Design'), workshop: tr('工作坊', 'Workshop'),
}))
const filters = computed(() => ({ all: tr('全部', 'All'), ...tracks.value }))
const people = computed(() => ({
  lin: { name: tr('林知夏', 'Zhixia Lin'), initials: 'ZL', role: tr('字体设计师', 'Type designer'),
    bio: tr('用六年记录上海街头的手写招牌，和老店主一起修复了三十余块店招。', 'Zhixia spent six years documenting Shanghai lettering and restored over thirty signs with local shopkeepers.') },
  chen: { name: tr('陈屿', 'Yu Chen'), initials: 'YC', role: tr('创意工程师', 'Creative coder'),
    bio: tr('为美术馆开发互动装置，关注浏览器图形与低功耗设备的结合。', 'Yu builds interactive museum installations with browser graphics on low-power devices.') },
  lu: { name: tr('陆遥', 'Yao Lu'), initials: 'YL', role: tr('空间建筑师', 'Architect'),
    bio: tr('街角计划发起人，和居民共同改造小型公共空间。', 'Yao founded Corner Project, working with residents to reclaim small public spaces.') },
  he: { name: tr('何一宁', 'Yining He'), initials: 'YH', role: tr('交互设计师', 'Interaction designer'),
    bio: tr('从乐器和玩具中寻找灵感，研究触觉、声音与动效的关系。', 'Inspired by instruments and toys, Yining explores the interplay of touch, sound and motion.') },
}))
function talk(id: string, day: number, offset: number, duration: number, track: keyof typeof tracks.value,
  person: keyof typeof people.value, title: string, intro: string) {
  const base = (day - 1) * 1440
  const begin = base + offset
  const end = begin + duration
  return { id, day, base, begin, end, duration, track, person, title, intro,
    slot: start ? time(begin, base) + ' – ' + time(end, base) : tr('时间待定', 'Time TBA') }
}
const sessions = computed(() => [
  talk('street', 1, 0, 50, 'main', 'lin', tr('从街头招牌到一套字', 'From street signs to a typeface'),
    tr('拆解手写招牌的笔画，把街区记忆带进字形。', 'Turn hand-painted lettering into a new typeface.')),
  talk('light', 1, 15, 45, 'engineering', 'chen', tr('用代码折一束光', 'Folding light with code'),
    tr('逐行搭建光栅投影，看看光线怎样沿曲面行走。', 'Build a projection line by line and follow light across a curved surface.')),
  talk('corner', 1, 60, 45, 'design', 'lu', tr('谁在设计我们的街角？', 'Who designs our street corners?'),
    tr('从一张长椅聊起，看看公共空间如何改变邻里。', 'See how one bench can change a whole neighborhood.')),
  talk('bounce', 1, 90, 90, 'workshop', 'he', tr('给按钮一点回弹', 'Design a tactile button'),
    tr('带上电脑，动手调节一条曲线，感受触控反馈的细微差别。', 'Bring a laptop and tune a motion curve to feel how a tap changes.')),
  talk('city', 2, 0, 50, 'main', 'lu', tr('城市是开放的客厅', 'The city as a living room'),
    tr('走进三个社区，比较居民如何改造同一套街道家具。', 'Compare three neighborhoods that adapted the same street furniture.')),
  talk('poster', 2, 30, 90, 'workshop', 'lin', tr('印一张城市海报', 'Print a city poster'),
    tr('用活字和街头拓印拼贴一张现场海报，材料由现场提供。', 'Combine movable type and street rubbings. Materials provided.')),
  talk('sound', 2, 60, 50, 'design', 'he', tr('一声轻响的分寸', 'The sound of a tap'),
    tr('对比六种提示音，练习为界面选择合适的声音。', 'Listen to six cues and learn when an interface needs sound.')),
  talk('pixels', 2, 120, 50, 'engineering', 'chen', tr('像素如何走出屏幕', 'Pixels beyond the screen'),
    tr('从传感器信号到展厅投影，拆解一件实时交互作品。', 'Follow a live installation from sensor input to gallery projection.')),
])
type Talk = ReturnType<typeof talk>
const visible = computed(() => sessions.value.filter(s => day.value === s.day && (track.value === 'all' || track.value === s.track)))
const current = computed(() => sessions.value.find(s => s.id === detail.value))
const guest = computed(() => Object.entries(people.value).find(([id]) => id === speaker.value)?.[1])
const saved = computed(() => sessions.value.filter(s => festival.value.saved.includes(s.id)))
const conflicts = computed(() => {
  const candidate = sessions.value.find(s => s.id === pending.value)
  return candidate ? saved.value.filter(s => s.begin < candidate.end && candidate.begin < s.end) : []
})
function remove(id: string) {
  festival.value.saved = festival.value.saved.filter(item => item !== id)
}
function save(replace: boolean) {
  if (!pending.value) return
  if (replace) conflicts.value.forEach(s => remove(s.id))
  festival.value.saved.push(pending.value)
  pending.value = undefined
}
function toggle(s: Talk) {
  if (festival.value.saved.includes(s.id)) return remove(s.id)
  pending.value = s.id
  if (!conflicts.value.length) save(false)
}
function dayName(d: number) {
  return tr('第 ' + d + ' 天', 'Day ' + d) + ' · ' + date((d - 1) * 1440)
}
const savedList = ref<HTMLElement>()
async function discard(id: string) {
  remove(id)
  await nextTick()
  savedList.value?.focus()
}
</script>

<template>
  <div class="fest-program">
    <section id="fest-agenda" class="fest-stack fest-anchor" tabindex="-1">
      <div class="fest-row">
        <h2 class="fest-heading">{{ tr('活动日程', 'Agenda') }}</h2>
        <button class="fest-link" @click="savedOpen = true">{{ tr('我的日程', 'My schedule') }} ({{ saved.length }}) ↗</button>
      </div>
      <div class="fest-days" :class="{ second: day === 2 }">
        <button v-for="d in [1, 2]" :key="d" class="fest-day" :aria-pressed="day === d" @click="day = d">{{ dayName(d) }}</button>
      </div>
      <div class="fest-actions">
        <button v-for="(label, id) in filters" :key="id" class="fest-chip" :aria-pressed="track === id" @click="track = id">{{ label }}</button>
      </div>
      <p v-if="start" class="fest-note">{{ tr('当地时间', 'Local time') }} · {{ zone }}</p>
      <div class="fest-sessions">
        <article v-for="s in visible" :key="s.id" class="fest-card fest-session">
          <button class="fest-open" @click="detail = s.id">
            <span class="fest-info"><strong class="fest-time">{{ s.slot }}</strong><span class="fest-tag" :data-track="s.track">{{ tracks[s.track] }}</span></span>
            <strong class="fest-sub">{{ s.title }}</strong>
            <span class="fest-note">{{ people[s.person].name }} · {{ people[s.person].role }}</span>
          </button>
          <button class="icon-btn fest-mark" :aria-pressed="festival.saved.includes(s.id)"
            :aria-label="(festival.saved.includes(s.id) ? tr('移出日程', 'Remove') : tr('加入日程', 'Save')) + ' · ' + s.title" @click="toggle(s)">
            <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4q0-1 1-1h12q1 0 1 1v17l-7-5-7 5z"/></svg>
          </button>
        </article>
      </div>
    </section>
    <section id="fest-speakers" class="fest-stack fest-anchor" tabindex="-1">
      <SpeakerRail :people="people" @open="speaker = $event" />
    </section>
    <section id="fest-invite" class="fest-stack fest-anchor fest-invite" tabindex="-1"><slot /></section>
  </div>

  <FestSheet v-if="savedOpen" :title="tr('我的日程', 'My schedule')" @close="savedOpen = false">
    <div ref="savedList" tabindex="-1" class="fest-stack">
      <p v-if="!saved.length" class="fest-note">{{ tr('还没有收藏，点击场次旁的书签添加日程。', 'Tap the bookmark beside a session to add it here.') }}</p>
      <template v-for="d in [1, 2]" :key="d">
        <strong v-if="saved.some(s => s.day === d)" class="fest-time">{{ dayName(d) }}</strong>
        <div v-for="s in saved.filter(item => item.day === d)" :key="s.id" class="fest-row">
          <button class="fest-open" @click="detail = s.id">
            <strong>{{ s.title }}</strong><span class="fest-note">{{ s.slot }} · {{ tracks[s.track] }}</span>
          </button>
          <button class="fest-link" :aria-label="tr('移除', 'Remove') + ' ' + s.title" @click="discard(s.id)">{{ tr('移除', 'Remove') }}</button>
        </div>
      </template>
    </div>
  </FestSheet>
  <FestSheet v-if="guest" :title="guest.name" @close="speaker = undefined">
    <div class="fest-info"><span class="fest-avatar" :data-person="speaker">{{ guest.initials }}</span><strong>{{ guest.role }}</strong></div>
    <p class="fest-note">{{ guest.bio }}</p>
    <button v-for="s in sessions.filter(item => item.person === speaker)" :key="s.id" class="fest-open fest-card" @click="detail = s.id">
      <strong>{{ s.title }} ↗</strong>
      <span class="fest-note">{{ dayName(s.day) }} · {{ s.slot }} · {{ tracks[s.track] }}</span>
    </button>
  </FestSheet>
  <FestSheet v-if="current" :title="current.title" @close="detail = undefined">
    <strong class="fest-time">{{ dayName(current.day) }} · {{ current.slot }}</strong>
    <span>{{ tracks[current.track] }} · {{ people[current.person].name }} · {{ current.duration }} {{ tr('分钟', 'min') }}</span>
    <p class="fest-note">{{ current.intro }}</p>
    <button class="btn btn-primary" @click="toggle(current)">
      {{ festival.saved.includes(current.id) ? tr('移出我的日程', 'Remove from schedule') : tr('加入我的日程', 'Add to my schedule') }}
    </button>
  </FestSheet>
  <FestSheet v-if="pending" :title="tr('日程冲突', 'Schedule conflict')" @close="pending = undefined">
    <p class="fest-note">{{ tr('所选场次与以下日程重叠', 'This session overlaps with') }}</p>
    <strong v-for="s in conflicts" :key="s.id">{{ s.title }} · {{ s.slot }}</strong>
    <button class="btn btn-primary" @click="save(false)">{{ tr('都保留', 'Keep both') }}</button>
    <button class="btn btn-secondary" @click="save(true)">{{ tr('替换冲突场次', 'Replace conflicting sessions') }}</button>
  </FestSheet>
</template>
`,
  'src/components/Invitation.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import { date, festival, start, title, venue } from '../festival'
import CodeArt from './CodeArt.vue'

const { tr } = useAppearance()
const perks = computed(() => [
  { n: 1, name: tr('电子壁纸', 'Digital wallpaper') },
  { n: 3, name: tr('限定贴纸', 'Festival stickers') },
  { n: 5, name: tr('帆布袋', 'Canvas tote') },
])
const link = computed(() => {
  const url = new URL(location.pathname, location.origin)
  url.searchParams.set('ref', festival.value.referral)
  return url.href
})
const field = ref<HTMLInputElement>()
const copied = ref<boolean>()
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value)
    copied.value = true
  } catch {
    field.value?.focus()
    field.value?.select()
    try { copied.value = document.execCommand('copy') }
    catch { copied.value = false }
  }
}
</script>

<template>
  <h2 class="fest-heading">{{ tr('邀请好友', 'Invite friends') }}</h2>
  <div class="fest-card fest-poster">
    <span class="fest-kicker">{{ tr('特别邀请', 'Guest invitation') }}</span>
    <strong class="fest-poster-title">{{ title }}</strong>
    <span>{{ start ? date() + ' – ' + date(1440) : date() }} · {{ venue }}</span>
    <div class="fest-row fest-tear">
      <div class="fest-open">
        <span>{{ tr('我的邀请码', 'Referral code') }}</span>
        <strong class="fest-serial">{{ festival.referral }}</strong>
        <small>{{ tr('图码仅供展示', 'Display code only') }}</small>
      </div>
      <CodeArt :code="link" />
    </div>
  </div>
  <div class="fest-row fest-share">
    <input ref="field" class="fest-input" readonly :aria-label="tr('邀请链接', 'Referral link')" :value="link" @focus="field?.select()" />
    <button class="btn btn-primary" @click="copy">{{ tr('复制链接', 'Copy link') }}</button>
  </div>
  <p v-if="copied !== undefined" role="status" class="fest-note fest-copy-status">{{ copied ? tr('链接已复制', 'Link copied') : tr('请手动复制已选链接', 'Copy the selected link manually') }}</p>
  <div class="fest-card fest-stack fest-rewards">
    <div class="fest-row">
      <strong class="fest-tick" :key="festival.invites">{{ tr('已邀请 ', 'Invited ') + festival.invites + ' / 5' }}</strong>
      <button class="fest-link" :disabled="festival.invites >= 5" @click="festival.invites++">{{ tr('模拟邀请', 'Simulate invite') }} +1</button>
    </div>
    <div class="fest-meter"><div class="fest-fill" :style="{ width: festival.invites * 20 + '%' }"></div></div>
    <div v-for="p in perks" :key="p.n" class="fest-row">
      <span>{{ p.n }} {{ tr('人', 'invites') }} · {{ p.name }}</span>
      <button class="fest-chip" :disabled="festival.invites < p.n || festival.claimed.includes(p.n)"
        @click="festival.claimed.push(p.n)">
        {{ festival.claimed.includes(p.n) ? tr('已领取', 'Claimed') : festival.invites < p.n ? tr('未解锁', 'Locked') : tr('领取', 'Claim') }}
      </button>
    </div>
  </div>
</template>
`,
  'src/components/TicketFlow.vue': String.raw`<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import { useReducedMotion } from '../composables/useReducedMotion'
import { activeCount, date, festival, money, official, start, stock, title, uniqueCode, venue, type Pass, type Tier } from '../festival'
import FestSheet from './FestSheet.vue'
import YkSelect from './YkSelect.vue'
import CodeArt from './CodeArt.vue'

const props = defineProps<{ initial: 'buy' | 'wallet' }>()
const emit = defineEmits<{ close: [] }>()
const { tr } = useAppearance()
const steps = computed(() => [tr('选票', 'Tickets'), tr('参会信息', 'Details'), tr('确认支付', 'Review'), tr('购票成功', 'Success')])
type Screen = 1 | 2 | 3 | 4 | 'wallet' | 'pass' | 'refund'
const screen = ref<Screen>(props.initial === 'buy' ? 1 : 'wallet')
const reduced = useReducedMotion()
const celebrating = ref(false)
// 仅在本次出票时播放，离开成功页、开启减弱动效或卸载时提前结束。
watch([screen, reduced], ([step, quiet], [previous], cleanup) => {
  if (step !== 4 || previous === 4 || quiet) return
  celebrating.value = true
  const timer = window.setTimeout(() => { celebrating.value = false }, 1500)
  cleanup(() => {
    window.clearTimeout(timer)
    celebrating.value = false
  })
})
const heading = computed(() => {
  if (screen.value === 'wallet') return tr('我的票夹', 'My tickets')
  if (screen.value === 'pass') return tr('电子票', 'E-ticket')
  if (screen.value === 'refund') return tr('申请退款', 'Request refund')
  return steps.value[screen.value - 1]!
})
const selected = ref<Tier['id']>(stock.value.find(t => t.left)?.id ?? 'early')
function tier(id: Tier['id']) {
  return stock.value.find(t => t.id === id)!
}
const choice = computed(() => tier(selected.value))
const quantity = ref(1)
const seatUnit = (count: number) => tr('席', count === 1 ? 'seat' : 'seats')
const limit = computed(() => Math.min(choice.value.left, choice.value.seats === 5 ? 2 : 6))
function startOrder() {
  const first = stock.value.find(t => t.left)
  if (!first) return
  attempted.value = false
  promo.value = ''
  quantity.value = 1
  selected.value = first.id
  screen.value = 1
}
function choose(id: Tier['id']) {
  selected.value = id
  quantity.value = Math.min(limit.value, quantity.value)
}

// 以分结算，定额优惠按订单抵扣。拆票时将余分均摊到前几张，避免退款总额因舍入漂移。
const promo = ref('')
const code = computed(() => promo.value.trim().toUpperCase())
const subtotal = computed(() => choice.value.price * quantity.value * 100)
const discount = computed(() => {
  if (code.value === 'EARLY20') return Math.round(subtotal.value * 0.2)
  if (code.value === 'VIP50' && selected.value === 'vip') return 5000
  if (code.value === 'TEAM100' && selected.value === 'team') return 10000
  return 0
})
const codeError = computed(() => {
  if (!code.value || discount.value) return ''
  return ['VIP50', 'TEAM100'].includes(code.value)
    ? tr('此优惠码不适用于当前票种', 'This code does not apply to this tier')
    : tr('无效优惠码，请修改或清空', 'Invalid code. Change or clear it.')
})
const total = computed(() => subtotal.value - discount.value)
const canBuy = computed(() => quantity.value >= 1 && quantity.value <= limit.value && !codeError.value)

const roles = computed(() => [
  ['designer', tr('设计师', 'Designer')], ['engineer', tr('工程师', 'Engineer')],
  ['product', tr('产品经理', 'Product manager')], ['student', tr('学生', 'Student')], ['other', tr('其他', 'Other')],
] as const)
const diets = computed(() => [
  ['none', tr('无特殊要求', 'No preference')], ['vegetarian', tr('素食', 'Vegetarian')],
  ['vegan', tr('纯素', 'Vegan')], ['gluten', tr('无麸质', 'Gluten-free')],
] as const)
const blank = () => ({ name: '', phone: '', email: '', company: '', invoiceTitle: '', taxId: '',
  role: 'other', diet: 'none', invoice: false, agree: false })
const guest = reactive(blank())
const attempted = ref(false)
const form = ref<HTMLFormElement>()
const fields = computed(() => [
  { key: 'name', label: tr('姓名', 'Name'), type: 'text', error: guest.name.trim() ? '' : tr('请填写姓名', 'Enter your name') },
  { key: 'phone', label: tr('手机号码', 'Phone'), type: 'tel',
    error: /^\+?\d{7,15}$/.test(guest.phone.replace(/[\s()-]/g, '')) ? '' : tr('请输入 7 至 15 位电话号码', 'Enter a 7–15 digit phone number') },
  { key: 'email', label: tr('电子邮箱', 'Email'), type: 'email',
    error: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(guest.email.trim()) ? '' : tr('请输入有效邮箱', 'Enter a valid email address') },
  { key: 'company', label: tr('公司或学校（可填个人）', 'Company or school (or Independent)'), type: 'text',
    error: guest.company.trim() ? '' : tr('请填写公司、学校或个人', 'Enter an organization or Independent') },
  { key: 'invoiceTitle', label: tr('发票抬头', 'Invoice title'), type: 'text',
    error: guest.invoiceTitle.trim() ? '' : tr('请填写发票抬头', 'Enter the invoice title') },
  { key: 'taxId', label: tr('税号', 'Tax ID'), type: 'text',
    error: /^[a-z0-9]{15,20}$/i.test(guest.taxId.trim()) ? '' : tr('税号须为 15 至 20 位字母或数字', 'Use 15–20 letters or digits') },
] as const)
const visibleFields = computed(() => fields.value.slice(0, guest.invoice ? 6 : 4))
const valid = computed(() => guest.agree && visibleFields.value.every(field => !field.error))
async function review() {
  attempted.value = true
  if (valid.value) {
    screen.value = 3
    return
  }
  await nextTick()
  const invalid = form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
  invalid?.focus({ preventScroll: true })
  invalid?.scrollIntoView({ block: 'center' })
}

const ticketCode = ref('')
const current = computed(() => festival.value.passes.find(p => p.code === ticketCode.value))
const statuses = computed(() => ({
  ready: tr('待核销', 'Ready'), used: tr('已核销', 'Checked in'), refunded: tr('已退款', 'Refunded'),
}))
function pay() {
  if (screen.value !== 3 || !canBuy.value || !valid.value) return
  const passes = Array.from({ length: quantity.value }, (_, i): Pass => ({
    code: 'DF-' + uniqueCode(), tier: selected.value, name: guest.name.trim(), status: 'ready',
    paid: Math.floor(total.value / quantity.value) + Number(i < total.value % quantity.value),
  }))
  festival.value.passes.unshift(...passes)
  ticketCode.value = passes[0]!.code
  Object.assign(guest, blank())
  screen.value = 4
}
function refund() {
  if (current.value?.status !== 'ready') return
  current.value.status = 'refunded'
  screen.value = 'wallet'
}
</script>

<template>
  <FestSheet :title="heading" :screen="screen" @close="emit('close')">
    <ol v-if="typeof screen === 'number'" class="fest-steps">
      <li v-for="(label, i) in steps" :key="label" class="fest-step" :class="{ reached: i < screen }"
        :aria-current="screen === i + 1 ? 'step' : undefined">{{ i + 1 }} {{ label }}</li>
    </ol>

    <template v-if="screen === 1">
      <div class="fest-stack fest-options">
        <button v-for="t in stock" :key="t.id" class="fest-tier" :data-tier="t.id" :disabled="!t.left"
          :aria-pressed="selected === t.id" @click="choose(t.id)">
          <span class="fest-row">
            <strong class="fest-tier-name">{{ t.name }}</strong>
            <strong class="fest-time">¥{{ t.price }}</strong>
            <span class="fest-note">{{ t.left ? tr('余 ', '') + t.left + tr(' 张', ' left') : tr('售罄', 'Sold out') }}</span>
          </span>
          <span class="fest-note">{{ t.perks }}</span>
        </button>
      </div>
      <div class="fest-row">
        <strong>{{ tr('数量', 'Quantity') }} · <span :key="quantity * choice.seats" class="fest-tick">{{ quantity * choice.seats }}</span> {{ seatUnit(quantity * choice.seats) }}</strong>
        <div class="fest-actions">
          <button class="icon-btn fest-square" :aria-label="tr('减少数量', 'Decrease quantity')" :disabled="quantity <= 1" @click="quantity--">−</button>
          <output><span :key="quantity" class="fest-tick">{{ quantity }}</span></output>
          <button class="icon-btn fest-square" :aria-label="tr('增加数量', 'Increase quantity')" :disabled="quantity >= limit" @click="quantity++">+</button>
        </div>
      </div>
      <label class="fest-label">{{ tr('优惠码（可选）', 'Promo code (optional)') }}
        <input v-model="promo" class="fest-input" maxlength="24" autocomplete="off" :aria-invalid="!!codeError" aria-describedby="promo-note" />
      </label>
      <p id="promo-note" role="status" :class="codeError ? 'fest-error' : 'fest-note'">
        {{ codeError || (discount ? code + tr(' 已生效', ' applied') : tr('EARLY20 八折 · VIP50 贵宾减 ¥50 · TEAM100 团队减 ¥100', 'EARLY20 20% off · VIP50 ¥50 off VIP · TEAM100 ¥100 off teams')) }}
      </p>
    </template>

    <form v-if="screen === 2" ref="form" class="fest-stack" novalidate autocomplete="off" @submit.prevent="review">
      <p class="fest-note">{{ tr('请使用示例信息。每张票均显示下方姓名，联系方式和发票资料仅用于本次确认。', 'Use sample data. All passes show this name. Contact and invoice details are only used for review.') }}</p>
      <template v-for="(field, index) in fields" :key="field.key">
        <div v-if="index === 4" class="fest-stack">
          <div class="fest-label">{{ tr('职业', 'Role') }}
            <YkSelect v-model="guest.role" :label="tr('职业', 'Role')" :options="roles" />
          </div>
          <div class="fest-label">{{ tr('饮食偏好', 'Dietary preference') }}
            <YkSelect v-model="guest.diet" :label="tr('饮食偏好', 'Dietary preference')" :options="diets" />
          </div>
          <label class="fest-check"><input v-model="guest.invoice" class="fest-box" type="checkbox" role="switch" />{{ tr('需要发票', 'Request invoice') }}</label>
        </div>
        <label v-if="index < 4 || guest.invoice" class="fest-label" :for="'guest-' + field.key">
          {{ field.label }}
          <input :id="'guest-' + field.key" v-model="guest[field.key]" class="fest-input" :type="field.type"
            required :maxlength="field.key === 'email' ? 254 : 60" :aria-invalid="attempted && !!field.error"
            :aria-describedby="attempted && field.error ? 'error-' + field.key : undefined" />
          <span v-if="attempted && field.error" :id="'error-' + field.key" class="fest-error" role="alert">{{ field.error }}</span>
        </label>
      </template>
      <label class="fest-check">
        <input v-model="guest.agree" class="fest-box" type="checkbox" required :aria-invalid="attempted && !guest.agree" :aria-describedby="attempted && !guest.agree ? 'agreement-error' : undefined"/>
        {{ tr('我同意购票条款，允许在本机保存姓名和票据，未核销可退款。', 'I agree to store my name and tickets on this device. Unused tickets may be refunded.') }}
      </label>
      <span v-if="attempted && !guest.agree" id="agreement-error" class="fest-error" role="alert">{{ tr('请先同意购票条款', 'Accept the ticket terms to continue') }}</span>
      <div class="fest-buttons">
        <button type="button" class="btn btn-secondary" @click="screen = 1">{{ tr('上一步', 'Back') }}</button>
        <button class="btn btn-primary" type="submit">{{ tr('确认信息', 'Review order') }}</button>
      </div>
    </form>

    <template v-if="screen === 3">
      <strong>{{ title }} · {{ choice.name }} × {{ quantity }} · {{ quantity * choice.seats }} {{ seatUnit(quantity * choice.seats) }}</strong>
      <div class="fest-card fest-stack">
        <div v-for="field in visibleFields" :key="field.key" class="fest-row">
          <span class="fest-note">{{ field.label }}</span><strong>{{ guest[field.key] }}</strong>
        </div>
        <div class="fest-row"><span>{{ roles.find(r => r[0] === guest.role)?.[1] }}</span><span>{{ diets.find(d => d[0] === guest.diet)?.[1] }}</span></div>
      </div>
      <p class="fest-note">{{ tr('仅模拟支付，不会扣款或开具发票。', 'Demo payment only. No charges or invoices.') }}</p>
    </template>

    <template v-if="screen === 1 || screen === 3">
      <div class="fest-totals" aria-live="polite">
        <div class="fest-row">{{ tr('小计', 'Subtotal') }}<span>{{ money(subtotal) }}</span></div>
        <div class="fest-row">{{ tr('优惠', 'Discount') }} {{ discount ? code : '' }}<span>−{{ money(discount) }}</span></div>
        <div class="fest-row fest-sub">{{ tr('实付', 'Total') }}<strong class="fest-time">{{ money(total) }}</strong></div>
      </div>
      <button v-if="screen === 1" class="btn btn-primary" :disabled="!canBuy" @click="screen = 2">{{ tr('下一步 · 参会信息', 'Next · Attendee details') }}</button>
      <div v-else class="fest-buttons">
        <button class="btn btn-secondary" @click="screen = 2">{{ tr('上一步', 'Back') }}</button>
        <button class="btn btn-primary" :disabled="!canBuy" @click="pay">{{ tr('模拟支付', 'Simulate payment') }} {{ money(total) }}</button>
      </div>
      <a v-if="official" class="fest-link" :href="official" target="_blank" rel="noopener noreferrer">{{ tr('前往正式报名页面', 'Official registration') }} ↗</a>
    </template>

    <template v-if="screen === 'wallet'">
      <p class="fest-note">{{ festival.passes.length ? tr('有效票数 ', 'Active tickets ') + activeCount : tr('还没有电子票，购票后可在这里查看。', 'No passes yet. Your tickets will appear here.') }}</p>
      <button v-for="p in festival.passes" :key="p.code" class="fest-tier" :data-tier="p.tier" @click="ticketCode = p.code; screen = 'pass'">
        <span class="fest-row"><strong class="fest-tier-name">{{ tier(p.tier).name }} · {{ p.name }}</strong><span>{{ statuses[p.status] }} ›</span></span>
        <span class="fest-note">{{ p.code }} · {{ money(p.paid) }}</span>
      </button>
      <button v-if="stock.some(t => t.left)" class="btn btn-primary" @click="startOrder">
        {{ tr('立即购票', 'Buy tickets') }}
      </button>
    </template>
    <template v-else-if="current && screen === 'refund'">
      <strong>{{ current.code }} · {{ money(current.paid) }}</strong>
      <p class="fest-note">{{ tr('确认后本票将失效，并释放全部席位。仅模拟退款。', 'This will void this pass and release its seats. No real funds are transferred.') }}</p>
      <button class="btn btn-primary" @click="refund">{{ tr('确认退款', 'Confirm refund') }}</button>
      <button class="btn btn-secondary" @click="screen = 'pass'">{{ tr('保留票据', 'Keep ticket') }}</button>
    </template>
    <template v-else-if="current && (screen === 4 || screen === 'pass')">
      <div v-if="screen === 4" class="fest-success" :class="{ celebrating }" aria-hidden="true">
        <svg class="fest-checkmark" viewBox="0 0 56 56">
          <circle cx="28" cy="28" r="27" fill="var(--tint)" />
          <path class="fest-check-stroke" d="M16 28l8 8 16-17" pathLength="1" fill="none"
            stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <div v-if="celebrating" class="fest-confetti">
          <i v-for="n in 14" :key="n" class="fest-spark" :style="{ '--n': n }"></i>
        </div>
      </div>
      <p v-if="screen === 4" role="status" class="fest-note">{{ tr('已出票 ', 'Issued ') + quantity + tr(' 张，可在我的票夹查看。', quantity === 1 ? ' pass. View it in My tickets.' : ' passes. View all in My tickets.') }}</p>
      <article class="fest-card fest-pass" :data-tier="current.tier">
        <strong>{{ title }}</strong>
        <span class="fest-note">{{ start ? date() + ' – ' + date(1440) : date() }} · {{ venue }}</span>
        <span class="fest-badge">{{ tier(current.tier).name }} · {{ tier(current.tier).seats }} {{ seatUnit(tier(current.tier).seats) }}</span>
        <strong class="fest-sub">{{ current.name }}</strong>
        <CodeArt v-if="current.status !== 'refunded'" :code="current.code" />
        <span class="fest-serial">{{ current.code }}</span>
        <span class="fest-note">{{ tr('演示票 · 不可扫码入场', 'Demo pass · Not valid for admission') }}</span>
        <div class="fest-row fest-tear"><strong role="status">{{ statuses[current.status] }}</strong><strong>{{ money(current.paid) }}</strong></div>
      </article>
      <button v-if="current.status !== 'refunded'" class="btn btn-primary" @click="current.status = current.status === 'used' ? 'ready' : 'used'">
        {{ current.status === 'used' ? tr('撤销核销', 'Undo check-in') : tr('模拟核销', 'Simulate check-in') }}
      </button>
      <button class="btn btn-secondary" @click="screen = 'wallet'">{{ tr('我的票夹', 'My tickets') }}</button>
      <button v-if="current.status === 'ready'" class="fest-link" @click="screen = 'refund'">{{ tr('取消并退款', 'Cancel and refund') }}</button>
    </template>
  </FestSheet>
</template>

<style scoped>
.fest-success {
  position: relative;
  justify-self: center;
  color: var(--brand);
  pointer-events: none;
}
.fest-checkmark { display: block; width: 3.5rem; height: 3.5rem; }
.celebrating .fest-check-stroke {
  stroke-dasharray: 1;
  animation: fest-draw calc(var(--duration) * 1.8) var(--ease) both;
}
@keyframes fest-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
.fest-confetti { position: absolute; inset: 50%; pointer-events: none; }
.fest-spark {
  --angle: calc(var(--n) * 360deg / 14);
  --reach: 4rem;
  position: absolute;
  width: 4px;
  height: 8px;
  border-radius: 2px;
  background: var(--yk-primary);
  animation: fest-burst calc(var(--duration) * 4) var(--ease) 140ms both;
}
.fest-spark:nth-child(even) { --reach: 5.25rem; background: var(--yk-secondary); }
.fest-spark:nth-child(3n) { background: var(--yk-accent); border-radius: 50%; height: 5px; }
@keyframes fest-burst {
  from { transform: rotate(var(--angle)) translateY(-1.5rem); opacity: 0; }
  15% { opacity: .85; }
  to { transform: rotate(var(--angle)) translateY(calc(-1 * var(--reach))) rotate(155deg); opacity: 0; }
}
</style>
`,
  'src/event.css': String.raw`@import './appearance.css';

html.fest-page {
  --fest-header: calc(62px + env(safe-area-inset-top, 0px));
  --fest-nav: 60px;
  -webkit-tap-highlight-color: transparent;
  -webkit-text-size-adjust: 100%;
  scroll-padding-block: calc(var(--fest-header) + var(--fest-nav)) calc(6rem + env(safe-area-inset-bottom, 0px));
}
.fest-anchor { scroll-margin-top: 1rem; min-width: 0; }
.fest-hero { scroll-margin-top: 0; }
.fest-page :is(button, a, [role="button"], [role="tab"], .fest-chip, .choice, .yk-option) {
  touch-action: manipulation;
  -webkit-user-select: none;
  user-select: none;
}
@media (pointer: coarse) {
  html.fest-page :is(input, textarea, select, .yk-trigger, .yk-option) { font-size: max(16px, 1rem); }
}
/* 共享外观样式也用于桌面样板。仅在此页的触屏环境还原其悬停效果，保留键盘焦点与选中态。 */
@media not all and (hover: hover) and (pointer: fine) {
  .fest-page :is(.btn, .swatch) { transform: none; }
  .fest-page .btn-secondary { box-shadow: none; }
  .fest-page[data-visual-style='minimal'] .btn-primary { box-shadow: none; }
  .fest-page .icon-btn { color: inherit; background: transparent; }
  .fest-page .fest-mark { color: var(--brand); }
  .fest-page .appearance-btn { background: var(--panel); }
  .fest-page [data-hint]::after { visibility: hidden; opacity: 0; }
  .fest-page .choice:not(.is-selected) { color: var(--muted); font-weight: inherit; }
  .fest-page .yk-trigger[aria-expanded=false] { border-color: var(--line); }
}
.fest {
  --gap: clamp(1.75rem, calc(var(--space) * .65), 4rem);
  --pad: clamp(1rem, calc(var(--space) * .34), 1.75rem);
  --tint: color-mix(in srgb, var(--yk-primary) 9%, var(--surface));
  --dock: calc(5rem + env(safe-area-inset-bottom, 0px));
  --bar: 0px;
  padding: 0 0 var(--dock) var(--bar);
}
/* 给直接叠在壁纸上的正文留出对比度，保留外观面板的遮罩调节。 */
[data-visual-style='wallpaper'] .fest { background: color-mix(in srgb, var(--paper) 62%, transparent); }
.fest-bar, .fest-content, .fest-footer {
  width: min(var(--yk-content), 100% - 2 * var(--gutter));
  margin-inline: auto;
}
.fest-head {
  position: sticky; top: 0; z-index: 40; height: var(--fest-header); padding-top: env(safe-area-inset-top, 0px);
  background: color-mix(in srgb, var(--panel) 82%, transparent);
  -webkit-backdrop-filter: blur(16px) saturate(1.3);
  backdrop-filter: blur(16px) saturate(1.3);
  border-bottom: 1px solid var(--line);
}
.fest-bar, .fest-brand, .fest-actions, .fest-info, .fest-meta, .fest-kicker, .fest-row, .fest-check, .fest-clock, .fest-buttons {
  display: flex;
  align-items: center;
  gap: .65rem;
}
.fest-row { justify-content: space-between; min-width: 0; }
.fest-bar { height: 100%; }
.fest-nav {
  position: sticky; top: var(--fest-header); z-index: 30;
  display: grid; place-items: center; height: var(--fest-nav);
  -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px);
}
.fest-segments {
  width: min(30rem, 100% - 2 * var(--gutter));
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
  position: relative; border: 1px solid var(--line); border-radius: 99px; padding: 4px;
  background: color-mix(in srgb, var(--tint) 88%, transparent);
  box-shadow: var(--shadow);
}
.fest-tab {
  position: relative; min-height: 40px; font-size: min(.9rem, 3.6vw); font-weight: 650;
  color: var(--muted); border-radius: inherit;
}
.fest-tab[aria-current] { color: var(--brand); }
.fest-indicator {
  position: absolute; inset: 4px auto 4px 4px; width: calc(25% - 2px);
  border-radius: inherit; background: var(--surface); box-shadow: 0 2px 8px #16123214;
  transition: transform var(--duration) cubic-bezier(0.22, 1, 0.36, 1);
}
.fest-brand { flex: none; font-size: 1.15rem; font-weight: 750; margin-right: auto; gap: .4rem; }
.fest-logo { color: var(--yk-primary); width: 2.2rem; height: 2.2rem; flex: none; }
.fest-bar :is(.fest-lang,.appearance-btn) { width: 40px; height: 40px; flex: none; }
.fest-lang { border: 1px solid var(--line); border-radius: var(--radius); font-size: .875rem; font-weight: 500; transition: background-color var(--duration) var(--ease), color var(--duration) var(--ease); }
.fest-link { display: inline-flex; align-items: center; justify-content: center; min-height: 42px; color: var(--brand); font-weight: 650; font-size: .9rem; }
.fest-hero { display: grid; position: relative; align-items: center; padding-block: var(--gap) 1.5rem; }
.fest-glow {
  position: absolute; inset: 0 0 auto auto; width: 53%; height: min(100%, 52vw);
  pointer-events: none;
  background: radial-gradient(ellipse, color-mix(in srgb, var(--yk-secondary) 14%, transparent), transparent 68%);
}
.fest-copy { container-type: inline-size; min-width: 0; }
.fest-kicker { color: var(--brand); font-size: .8rem; font-weight: 800; letter-spacing: .13em; text-transform: uppercase; }
.fest-kicker::before { content: ''; width: 1.7rem; height: 2px; background: currentColor; }
.fest-edition { width: 65%; font-size: clamp(.68rem, 3.6cqi, .8rem); gap: .4rem; letter-spacing: .08em; }
.fest-edition::before { width: min(1.7rem, 6cqi); }
.fest-title {
  width: 65%;
  margin: .6rem 0 1.15rem;
  font-size: clamp(2rem, 12.6cqi, 4.25rem);
  line-height: 1.1;
  letter-spacing: -.045em;
  text-wrap: balance;
}
.fest-title:lang(en) { font-size: clamp(1.9rem, 11cqi, 4rem); }
.fest-art { position: absolute; width: 37%; max-height: calc(3.5rem + 14vw); right: -2%; top: calc(var(--gap) - .85rem); pointer-events: none; }
.fest-intro { margin: 0; color: var(--muted); line-height: 1.75; font-size: clamp(1rem, 3.7cqi, 1.2rem); white-space: pre-wrap; text-wrap: pretty; }
.fest-meta { flex-wrap: wrap; gap: .35rem 1.25rem; margin-block: 1rem 1.3rem; }
.fest-info { font-size: .9rem; gap: .45rem; font-weight: 560; flex-wrap: wrap; }
.fest-glyph { width: 1.25rem; height: 1.25rem; flex: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.75; fill: none; }
.fest-info .fest-glyph { color: var(--brand); }
.fest-actions, .fest-buttons { flex-wrap: wrap; gap: .45rem; }
.fest .btn { min-height: 44px; white-space: normal; padding: .65rem 1rem; }
.fest .icon-btn:not(.appearance-btn) { min-height: 40px; min-width: 40px; }
.fest-buttons .btn-primary { flex: 1 1 auto; }
.fest-card {
  min-width: 0;
  background: var(--panel);
  backdrop-filter: var(--frost);
  box-shadow: var(--shadow);
  border-radius: calc(var(--radius) * 1.5);
  border: 1px solid var(--line);
  padding: var(--pad);
}
.fest-heading { font-size: 1.55rem; line-height: 1.35; letter-spacing: -.025em; margin: 0; scroll-margin-top: 1.5rem; }
.fest-sub { font-size: 1.15rem; line-height: 1.45; font-weight: 700; margin: 0; }
.fest-note, .fest-error { color: var(--muted); font-size: .89rem; margin: 0; font-weight: 450; }
.fest-error { color: #b12a41; }
[data-mode='dark'] .fest-error { color: #ffa0ab; }
.fest-stack, .fest-strip, .fest-sessions, .fest-program, .fest-label, .fest-sheet-body, .fest-open, .fest-pass, .fest-tier {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
  align-content: start;
  min-width: 0;
}
.fest-strip { gap: .7rem; align-items: center; }
.fest-clock { container: countdown / inline-size; justify-content: space-between; gap: .2rem; color: var(--muted); font-size: .78rem; }
.fest-digit { display: inline-flex; white-space: nowrap; align-items: baseline; gap: .22rem; }
.fest-number { color: var(--ink); font-size: clamp(1.15rem, 6.5cqi, 2rem); line-height: 1.3; font-variant-numeric: tabular-nums; }
.fest-separator { margin-right: .3rem; color: var(--brand); font-weight: 750; }
.fest-stock { font-size: .9rem; }
.fest-meter { height: 6px; border-radius: 1rem; overflow: hidden; background: var(--line); margin-top: .45rem; }
.fest-fill { height: 100%; background: linear-gradient(90deg,var(--yk-primary),var(--yk-secondary)); transition: width var(--duration) var(--ease); }
.fest-program { gap: var(--gap); margin-block: var(--gap); }
.fest-stock, .fest-tick, .fest-count { font-variant-numeric: tabular-nums; }
.fest-tick { display: inline-block; }
.fest-share .btn { flex: none; }
.fest-days {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  position: relative;
  background: var(--tint);
  padding: 4px;
  border-radius: 2rem;
}
.fest-days::before {
  content: '';
  position: absolute;
  inset: 4px auto 4px 4px;
  width: calc(50% - 4px);
  background: var(--surface);
  border-radius: inherit;
  box-shadow: var(--shadow);
  transition: transform var(--duration) var(--ease);
}
.fest-days.second::before { transform: translateX(100%); }
.fest-day, .fest-chip { min-height: 42px; border-radius: 2rem; font-size: .88rem; font-weight: 620; }
.fest-day { position: relative; white-space: normal; color: var(--muted); }
.fest-day[aria-pressed=true], .fest-time, .fest-mark { color: var(--brand); }
.fest-chip { padding: .3rem .8rem; border: 1px solid var(--line); transition: background-color var(--duration) var(--ease); }
.fest-chip[aria-pressed=true] { background: var(--fill); border-color: var(--fill); color: white; }
.fest-session { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: .4rem; padding: 0; }
.fest-open, .fest-tier, .fest-person { white-space: normal; text-align: left; transition: transform var(--duration) var(--ease), border-color var(--duration) var(--ease); }
.fest-open { gap: .38rem; min-height: 42px; flex: 1; }
.fest-session .fest-open { padding: var(--pad) 0 var(--pad) var(--pad); }
.fest-mark { margin: calc(var(--pad) - .5rem) calc(var(--pad) - .5rem) 0 0; }
.fest-mark[aria-pressed=true] .fest-glyph { fill: currentColor; }
.fest-time, .fest-totals { font-variant-numeric: tabular-nums; }
.fest-tag { border-radius: .4rem; font-size: .76rem; padding: .08rem .45rem; font-weight: 650; background: var(--tint); color: var(--brand); }
.fest-tag[data-track=engineering] { color: #065650; background: #ccfaf1; }
.fest-tag[data-track=design] { color: #9d3912; background: #ffead8; }
.fest-tag[data-track=workshop] { color: #953053; background: #ffdeee; }
.fest-speakers {
  --card: 76%;
  display: flex; gap: .75rem; position: relative; min-width: 0; overflow-x: auto;
  overscroll-behavior-x: contain; scrollbar-width: none; padding-block: .4rem 1rem;
}
.fest-speakers::-webkit-scrollbar { display: none; }
.fest-person {
  flex: 0 0 var(--card); align-content: center;
  background: linear-gradient(155deg, color-mix(in srgb, var(--yk-primary) 6%, transparent), transparent 60%), var(--panel);
}
.fest-person.is-active { border-color: color-mix(in srgb, var(--brand) 50%, var(--line)); }
.fest-person:focus-visible { outline-offset: -4px; }
@media (max-width: 39.99rem) {
  .fest-person:first-child { margin-left: calc((100% - var(--card)) / 2); }
  .fest-person:last-child { margin-right: calc((100% - var(--card)) / 2); }
  .fest .fest-hero-invite { display: none; }
  .fest-dock:not(.is-visible) { transform: translate3d(0, 105%, 0); visibility: hidden; }
  .fest-dock { transition: transform var(--duration) var(--ease), visibility var(--duration); }
}
.fest-person { display: grid; justify-items: center; gap: .25rem; text-align: center; padding-inline: .5rem; }
.fest-avatar {
  display: grid; place-items: center; width: 3.6rem; height: 3.6rem; flex: none; border-radius: 50%;
  color: #15152c; font-weight: 800; font-size: 1.1rem; margin-bottom: .35rem;
  background: linear-gradient(130deg,#e2dafa,#ac9cff);
}
.fest-avatar[data-person=chen] { background: linear-gradient(130deg,#c1f6eb,#68ceca); }
.fest-avatar[data-person=lu] { background: linear-gradient(130deg,#ffeacf,#ffb485); }
.fest-avatar[data-person=he] { background: linear-gradient(130deg,#ffe0f2,#fa96ce); }
.fest-poster {
  display: grid; gap: .5rem; color: white;
  background: radial-gradient(ellipse at 110% 10%,var(--yk-secondary),transparent 48%),
    repeating-radial-gradient(circle at 95% 5%,transparent 0 7px,#ffffff18 8px 9px),
    linear-gradient(135deg,#191735,color-mix(in srgb,var(--fill) 80%,#161535));
}
.fest-poster .fest-kicker { color: inherit; }
.fest-poster-title { font-size: 2rem; letter-spacing: -.04em; line-height: 1.25; }
.fest-tear { border-top: 1px dashed currentColor; padding-top: 1rem; margin-top: .65rem; width: 100%; }
.fest-code { width: 5.44rem; max-width: 100%; height: auto; border-radius: 6px; flex: none; }
.fest-serial { font: 650 1rem/1.5 ui-monospace, monospace; letter-spacing: .04em; }
.fest-footer { padding-right: 3rem; display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: .75rem; padding-block: 1.5rem; border-top: 1px solid var(--line); }
.fest-page .fest-up { background: var(--surface); border: 1px solid var(--line); }
.fest-dock {
  position: fixed; inset: auto 0 0 var(--bar); z-index: 3; background: var(--surface); box-shadow: 0 -8px 30px #1513390a;
  border-top: 1px solid var(--line); padding: .68rem .7rem calc(.68rem + env(safe-area-inset-bottom, 0px));
}
.fest-dock-inner { width: min(100%, 36rem); margin: auto; display: flex; gap: .7rem; align-items: center; }
.fest-shortcut { display: grid; justify-items: center; position: relative; font-size: .75rem; gap: .2rem; min-width: 44px; min-height: 46px; white-space: normal; flex-shrink: 1; line-height: 1.3; }
.fest-count { position: absolute; inset: -.3rem -.2rem auto auto; color: white; background: var(--fill); padding-inline: .26rem; font-size: .68rem; border-radius: 1rem; }
.fest-price { margin-left: auto; text-align: right; font-size: .77rem; line-height: 1.25; }
.fest-from { color: var(--brand); font-size: 1.3rem; white-space: nowrap; }
.fest-dock .fest-buy { flex: 1 1 auto; max-width: 12rem; min-width: 5rem; padding-inline: .55rem; }
html:has(.fest-sheet[open]) { overflow: hidden; }
.fest-sheet {
  position: fixed; inset: auto 0 0; margin: 0 auto; padding: 0;
  width: min(100%, 33rem); max-width: 100%; max-height: calc(100dvh - max(2rem, env(safe-area-inset-top, 0px)));
  background: var(--surface); color: var(--ink); border: 0; border-radius: calc(var(--radius) * 2) calc(var(--radius) * 2) 0 0;
  overscroll-behavior: contain; box-shadow: 0 -10px 64px #13102526;
}
.fest-sheet::backdrop { background: #0d0e275c; backdrop-filter: blur(4px); }
.fest-sheet-body { --inset: clamp(1rem,5vw,1.5rem); padding: 0 var(--inset) calc(1.5rem + env(safe-area-inset-bottom, 0px)); }
.fest-sheet-head { padding-block: .65rem; }
.fest-steps { list-style: none; display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); padding: 0; margin: 0; gap: .35rem; }
.fest-step { padding-top: .35rem; border-top: 3px solid var(--line); color: var(--muted); font-size: .76rem; }
.fest-step.reached { color: var(--brand); border-color: currentColor; font-weight: 650; }
.fest-options { gap: .55rem; }
.fest-tier { border: 1px solid var(--line); border-radius: var(--radius); padding: .75rem; gap: .25rem; }
.fest-tier[aria-pressed=true] { background: var(--tint); border-color: var(--brand); box-shadow: inset 0 0 0 1px var(--brand); }
.fest-tier-name { padding-left: .6rem; border-left: 4px solid var(--tier); margin-right: auto; }
[data-tier=early] { --tier: #0b7163; }
[data-tier=standard] { --tier: #375bb3; }
[data-tier=vip] { --tier: #96441c; }
[data-tier=team] { --tier: #7943b3; }
.fest-square { border: 1px solid var(--line); }
.fest-totals { display: grid; gap: .4rem; padding-top: .85rem; border-top: 1px dashed var(--line); }
.fest-label { gap: .35rem; font-weight: 600; font-size: .92rem; --select-size: 1rem; --select-padding: .7rem .8rem; }
.fest-input { border: 1px solid color-mix(in srgb, var(--ink) 30%, transparent); background: var(--surface); padding: .6rem .8rem; font-size: 1rem; font-weight: 400; border-radius: var(--radius); min-width: 0; width: 100%; min-height: 44px; }
.fest-input[aria-invalid=true] { border-color: #cd4460; }
.fest-check { font-size: .92rem; min-height: 44px; cursor: pointer; }
.fest-box { flex: none; width: 20px; height: 20px; margin: 0; accent-color: var(--fill); }
.fest-pass { border-top: 5px solid var(--tier); text-align: center; gap: .55rem; justify-items: center; }
.fest-pass .fest-code { width: 10.875rem; }
.fest-badge { background: var(--tier); color: white; border-radius: 1rem; font-weight: 650; font-size: .85rem; padding: .18rem .85rem; }
@media (max-width: 26rem) {
  .fest-dock-inner { gap: .45rem; }
  .fest-shortcut:lang(en) { font-size: .7rem; }
  .fest-dock .fest-buy:lang(en) { font-size: .9rem; padding-inline: .45rem; }
  .fest-price:lang(en) { display: grid; }
}
@media (max-width: 23rem) {
  .fest-dock-inner { gap: .35rem; }
  .fest-price { font-size: .7rem; }
  .fest-from { font-size: 1rem; }
  .fest { --dock: calc(5.75rem + env(safe-area-inset-bottom, 0px)); }
  .fest-edition { font-size: .66rem; letter-spacing: .04em; }
  .fest-dock .fest-buy { font-size: .86rem; }
  .fest-separator { display: none; }
  .fest-title { font-size: 12cqi; }
  .fest-day { font-size: .79rem; }
}
@media (min-width: 40rem) {
  .fest .fest-hero-buy { display: none; }
  .fest-speakers { --card: calc((100% - 1.5rem) / 3); }
  .fest-hero { grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 1rem; padding-block: var(--gap); }
  .fest-art { position: static; width: 100%; max-height: none; }
  .fest-edition { width: 100%; font-size: .8rem; letter-spacing: .13em; }
  .fest-title, .fest-title:lang(en) { width: 100%; font-size: clamp(2rem, 15cqi, 5.6rem); }
  .fest-strip { grid-template-columns: 1.2fr 1fr; gap: 2rem; }
  .fest-clock { justify-content: space-around; }
  .fest-dock-inner { gap: 1.5rem; }
  .fest-shortcut { font-size: .84rem; min-width: 4.5rem; }
}
@media (min-width: 54rem) {
  .fest-sessions, .fest-invite { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .fest-invite .fest-heading { grid-column: 1 / -1; }
  .fest-share, .fest-copy-status { grid-column: 1; }
  .fest-rewards { grid-column: 2; grid-row: 2 / 4; }
  .fest-day { min-height: 46px; }
  .fest-strip { gap: var(--gap); }
  .fest-clock { font-size: 1rem; }
  .fest-digit { gap: .4rem; }
  .fest-up { position: fixed; right: 1.5rem; bottom: calc(1.15rem + env(safe-area-inset-bottom, 0px)); }
  .fest-footer { padding-right: 0; }
}
@container countdown (max-width: 30rem) {
  .fest-digit { display: grid; justify-items: center; gap: .15rem; }
  .fest-separator { display: none; }
}
@media (min-width: 68rem) {
  html:is([data-layout='rail'], [data-layout='sidebar']).fest-page { --fest-header: 0px; }
  [data-layout='sidebar'] .fest { --bar: 13rem; }
  [data-layout='rail'] .fest { --bar: 72px; }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest { padding-left: var(--bar); }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-head {
    position: fixed; inset: 0 auto 0 0; width: var(--bar); height: auto; border-right: 1px solid var(--line);
    background: var(--panel); -webkit-backdrop-filter: var(--frost, none); backdrop-filter: var(--frost, none);
  }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-bar {
    width: 100%; flex-direction: column; padding-block: 1.5rem;
  }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-bar .fest-lang { width: 44px; height: 44px; border: 0; }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-bar .appearance-btn { width: 2.625rem; height: 2.625rem; }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-brand { margin: 0 0 auto; }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-bar .appearance-btn::after {
    left: calc(100% + 10px); right: auto; top: 0;
  }
  [data-layout='rail'] .fest-wordmark { display: none; }
}
@media (hover: hover) and (pointer: fine) {
  .fest-tab:hover { color: var(--brand); }
  .fest-lang:hover { background: var(--tint); color: var(--brand); }
  .fest-link:hover { color: var(--brand); text-decoration: underline; }
  .fest-chip:hover, .fest-square:hover { background: var(--tint); }
  .fest-open:hover, .fest-person:hover { color: var(--brand); }
  .fest-person:hover, .fest-tier:enabled:hover { border-color: var(--brand); transform: translateY(var(--lift)); }
  .fest-shortcut:hover { color: var(--brand); }
}

@keyframes fest-tick {
  from { opacity: .52; transform: translate3d(0, .24em, 0) rotateX(-24deg); }
}
@media (prefers-reduced-motion: no-preference) {
  html.fest-page:not([data-motion='reduced']) {
    scroll-snap-type: y proximity;
  }
  .fest-page:not([data-motion='reduced']) .fest-anchor { scroll-snap-align: start; }
  .fest-page:not([data-motion='reduced']) .fest-speakers { scroll-snap-type: x mandatory; }
  .fest-page:not([data-motion='reduced']) .fest-person {
    scroll-snap-align: center;
    scale: .96;
  }
  .fest-page:not([data-motion='reduced']) .fest-person.is-active { scale: 1; }
  .fest-page:not([data-motion='reduced']) .fest-glow { transform: translate3d(0, calc(var(--travel, 0px) * .12), 0); }
  .fest-page:not([data-motion='reduced']) .fest-art { transform: translate3d(0, calc(var(--travel, 0px) * -.045), 0); }
  .fest-page:not([data-motion='reduced']) .fest-tick { animation: fest-tick var(--duration) var(--ease); }
  html.fest-page:not([data-motion='reduced']) :is(button, a, [role="button"], [role="tab"], .choice, .yk-option) {
    transition: transform 140ms cubic-bezier(0.23, 1, 0.32, 1), scale var(--duration) var(--ease),
      color var(--duration) var(--ease), background-color var(--duration) var(--ease), border-color var(--duration) var(--ease);
  }
  html.fest-page:not([data-motion='reduced']) :is(button, a, [role="button"], [role="tab"], .choice, .yk-option):not(:disabled):active {
    transform: scale(0.97);
  }
}
`,
  'src/components/FestivalArt.vue': `<script setup lang="ts">
// 沿贝塞尔曲线逐层收拢高光，形成折扇起伏的纸边。
const ridges = Array.from({ length: 36 }, (_, i) => {
  const t = i / 36
  return 'M 11 4 C ' + (143 - t * 70) + ' ' + (-56 + t * 58) + ' ' +
    (223 - t * 35) + ' ' + (-49 + t * 77) + ' 213 32 Q ' + (180 - t * 47) +
    ' ' + (72 + t * 21) + ' 11 4'
})
</script>

<template>
  <svg class="fest-art" viewBox="0 0 560 448" aria-hidden="true">
    <defs>
      <pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse">
        <circle cx="8" cy="8" r="1.1" fill="var(--brand)" opacity=".23"/>
      </pattern>
      <linearGradient id="fold" x1=".06" y1=".84" x2=".98" y2=".27">
        <stop stop-color="var(--fill)"/><stop offset=".38" stop-color="var(--yk-primary)"/>
        <stop offset=".79" stop-color="var(--yk-accent)"/><stop offset="1" stop-color="#f0fcff"/>
      </linearGradient>
      <linearGradient id="edge" x1=".1" y1=".9" x2=".85" y2=".1">
        <stop stop-color="#150c5b"/><stop offset=".45" stop-color="var(--fill)"/>
        <stop offset=".85" stop-color="var(--yk-primary)"/><stop offset="1" stop-color="#c4bcff"/>
      </linearGradient>
      <radialGradient id="shade"><stop stop-color="var(--yk-primary)" stop-opacity=".4"/><stop offset="1" stop-color="var(--yk-primary)" stop-opacity="0"/></radialGradient>
      <g id="petal">
        <path fill="url(#edge)" d="M11 4C143 -56 223 -49 213 32Q163 115 11 4Z"/>
        <path fill="url(#fold)" d="M11 4C143 -56 223 -49 213 32Q180 72 11 4Z"/>
        <path v-for="(line,i) in ridges" :key="i" :d="line" fill="none" stroke="#fff" stroke-width=".85" opacity=".46"/>
        <path d="M11 4C143 -56 223 -49 213 32" fill="none" stroke="white" stroke-width="1.4"/>
      </g>
    </defs>
    <rect x="32" y="64" width="496" height="320" fill="url(#grid)"/>
    <g stroke="var(--brand)" opacity=".64" fill="none">
      <path d="M25 64h14m-7-7v14M25 384h14m-7-7v14M521 64h14m-7-7v14M521 384h14m-7-7v14"/>
      <ellipse cx="280" cy="224" rx="277" ry="99" transform="rotate(-31 280 224)" stroke-dasharray="2 6"/>
    </g>
    <ellipse cx="280" cy="402" rx="191" ry="40" fill="url(#shade)"/>
    <g transform="translate(280 210) rotate(-18) skewX(-14) scale(1 .80)">
      <use v-for="n in 12" :key="n" href="#petal" :transform="'rotate(' + n * 30 + ') translate(22 0)'"/>
    </g>
  </svg>
</template>
`,
  'README.md': `# H5 活动专题

执行 pnpm install、pnpm dev 本地预览，pnpm build 检查类型并构建 dist。

公开活动信息写在 src/template-config.json，请勿填入凭证。开始时间须含 ISO 时区，页面自动换算访客当地时间。演示议程在 src/components/Programme.vue，活动文案和票种在 src/festival.ts，自定义标题与简介保持原文。

模拟支付和核销仅供体验，请使用示例姓名。按活动名称和开始时间区分本机记录，localStorage 中保存姓名、电子票、收藏与邀请进度。联系方式和发票资料不写入存储。清除站点数据会重置记录，库存仅限当前浏览器演示，不支持并发交易。图码仅供展示。正式报名链接须为不含账号密码的 HTTP(S) 地址。外观和语言偏好保存在当前浏览器。

分区导航会跟随页面滚动，嘉宾卡片可横滑或用箭头切换。手机上可从首屏或滚动后出现的底栏购票，下拉弹层顶部手柄、点击关闭按钮或按 Escape 可退出。外观中的“减弱”或系统减弱动态效果会关闭视差、滚动吸附、数字跳动与庆祝动画，保留手动导航和关闭操作。
`,
  "index.html": "<!doctype html>\n<html lang=\"zh-CN\"><head><meta charset=\"UTF-8\" /><meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0, viewport-fit=cover\" /><title>demo-h5-event</title></head><body><div id=\"app\"></div><script type=\"module\" src=\"/src/main.ts\"></script></body></html>\n",
  "src/components/SpeakerRail.vue": String.raw`<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useAppearance } from '../composables/useAppearance'
import { useReducedMotion } from '../composables/useReducedMotion'

defineProps<{ people: Record<string, { name: string; initials: string; role: string }> }>()
defineEmits<{ open: [id: string] }>()
const { tr } = useAppearance()
const reduced = useReducedMotion()
const rail = ref<HTMLElement>()
const active = ref(0)
const atStart = ref(true)
const atEnd = ref(false)
let frame = 0
let observer: ResizeObserver

// 用未缩放的布局宽度测距，避免按压和切换焦点时反复改变吸附目标。
function update() {
  frame = 0
  const el = rail.value
  if (!el) return
  const center = el.scrollLeft + el.clientWidth / 2
  let distance = Infinity
  let nearest = 0
  Array.from(el.children).forEach((card, i) => {
    if (!(card instanceof HTMLElement)) return
    const delta = Math.abs(card.offsetLeft + card.offsetWidth / 2 - center)
    if (delta < distance) {
      distance = delta
      nearest = i
    }
  })
  active.value = nearest
  atStart.value = el.scrollLeft < 1
  atEnd.value = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1
}
function schedule() {
  if (!frame) frame = requestAnimationFrame(update)
}
function move(step: number) {
  const el = rail.value
  const card = el?.children[active.value + step]
  if (!el || !(card instanceof HTMLElement)) return
  el.scrollTo({ left: card.offsetLeft + (card.offsetWidth - el.clientWidth) / 2,
    behavior: reduced.value ? 'instant' : 'smooth' })
}
onMounted(() => {
  observer = new ResizeObserver(schedule)
  if (rail.value) observer.observe(rail.value)
  update()
})
onBeforeUnmount(() => {
  observer.disconnect()
  cancelAnimationFrame(frame)
})
</script>

<template>
  <div class="fest-row">
    <h2 id="fest-guest-title" class="fest-heading">{{ tr('分享嘉宾', 'Speakers') }}</h2>
    <div class="fest-actions">
      <button v-for="step in [-1, 1]" :key="step" class="icon-btn fest-square"
        :disabled="step < 0 ? atStart : atEnd"
        :aria-label="step < 0 ? tr('上一位嘉宾', 'Previous speaker') : tr('下一位嘉宾', 'Next speaker')"
        @click="move(step)">
        <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path :d="step < 0 ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'"/>
        </svg>
      </button>
    </div>
  </div>
  <div ref="rail" class="fest-speakers" role="group" aria-labelledby="fest-guest-title" @scroll.passive="schedule">
    <button v-for="(p, id, i) in people" :key="id" class="fest-card fest-person"
      :class="{ 'is-active': i === active }" @click="$emit('open', id)">
      <span class="fest-avatar" :data-person="id" aria-hidden="true">{{ p.initials }}</span>
      <strong>{{ p.name }}</strong><span class="fest-note">{{ p.role }}</span>
    </button>
  </div>
</template>
`,
  "src/composables/useFestivalScroll.ts": String.raw`import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useReducedMotion } from './useReducedMotion'

export const sections = ['home', 'agenda', 'speakers', 'invite'] as const
type Section = typeof sections[number]

export function useFestivalScroll() {
  const reduced = useReducedMotion()
  const active = ref<Section>('home')
  const pastHero = ref(false)
  const nav = ref<HTMLElement>()
  const root = document.documentElement
  const target = (section: Section) => document.getElementById('fest-' + section)
  let frame = 0
  let observer: ResizeObserver

  function update() {
    frame = 0
    const hero = target('home')
    if (!hero || !nav.value) return
    const edge = nav.value.getBoundingClientRect().bottom
    const bounds = hero.getBoundingClientRect()
    const atEnd = window.scrollY + window.innerHeight >= root.scrollHeight - 2
    // 最后一节可能不足一屏，滚到底部时仍应命中邀请区。
    let current: Section = 'home'
    for (const section of sections) {
      const element = target(section)
      if (element && element.getBoundingClientRect().top <= edge + 32) current = section
    }
    active.value = atEnd ? 'invite' : current
    pastHero.value = bounds.bottom <= edge + 24 || atEnd
    if (reduced.value) hero.style.removeProperty('--travel')
    else {
      // 将视差限制在首屏前 350px，后续滚动不再扩大位移。
      const travel = Math.min(350, Math.max(0, window.scrollY))
      hero.style.setProperty('--travel', travel + 'px')
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update)
  }

  function reveal(section: Section, focus = false) {
    const element = target(section)
    if (focus) element?.focus({ preventScroll: true })
    const behavior = reduced.value ? 'instant' : 'smooth'
    if (section === 'home') window.scrollTo({ top: 0, behavior })
    else element?.scrollIntoView({ block: 'start', behavior })
  }

  watch(reduced, schedule)
  onMounted(() => {
    root.classList.add('fest-page')
    observer = new ResizeObserver(schedule)
    for (const section of sections) {
      const element = target(section)
      if (element) observer.observe(element)
    }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    update()
  })
  onBeforeUnmount(() => {
    root.classList.remove('fest-page')
    observer.disconnect()
    window.removeEventListener('scroll', schedule)
    window.removeEventListener('resize', schedule)
    cancelAnimationFrame(frame)
  })
  return { active, pastHero, nav, reveal }
}
`,
  "src/composables/useReducedMotion.ts": String.raw`import { inject, onBeforeUnmount, provide, readonly, ref, type InjectionKey, type Ref } from 'vue'

const motionKey: InjectionKey<Readonly<Ref<boolean>>> = Symbol('festival-motion')

export function useReducedMotion(): Readonly<Ref<boolean>> {
  const inherited = inject(motionKey, null)
  if (inherited) return inherited

  // 以共享外观写入的根属性为准，让滚动、弹层和庆祝动画与 CSS 使用同一判定。
  const root = document.documentElement
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const matches = () => media.matches || root.dataset.motion === 'reduced'
  const reduced = ref(matches())
  const update = () => { reduced.value = matches() }
  const observer = new MutationObserver(update)
  observer.observe(root, { attributeFilter: ['data-motion'] })
  media.addEventListener('change', update)
  onBeforeUnmount(() => {
    observer.disconnect()
    media.removeEventListener('change', update)
  })
  const preference = readonly(reduced)
  provide(motionKey, preference)
  return preference
}
`,
};
