import { spaAppearance } from './spa-appearance.js';

export const files: Record<string, string> = {
  ...spaAppearance('topnav'),
  "src/template-config.json": "{\n  \"name\": $M{app.name},\n  \"startsAt\": $M{event.startsAt},\n  \"registrationUrl\": $M{registration.url},\n  \"description\": $M{event.description}\n}\n",
  "src/event.ts": "export function eventDate(value: string): string | null {\n  // Require an ISO timestamp with a timezone so visitors see the same instant.\n  if (!/^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}(?::\\d{2})?(?:Z|[+-]\\d{2}:\\d{2})$/.test(value)) return null\n  const [year, month, day] = value.slice(0, 10).split('-').map(Number)\n  if (!year || !month || !day || month > 12 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null\n  const date = new Date(value)\n  return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN') : null\n}\nexport function registrationLink(value: string): string | null {\n  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null }\n  catch { return null }\n}\n",
  'src/App.vue': String.raw`<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import AppearanceButton from './components/AppearanceButton.vue'
import FestivalArt from './components/FestivalArt.vue'
import RegistrationForm from './components/RegistrationForm.vue'
import { useAppearance, useAppearanceRuntime } from './composables/useAppearance'
import config from './template-config.json'
import { eventDate } from './event'
// 先加载基础模板可选的主题资产，保留原样式文件与资产锁。
import './style.css'
import './event.css'

useAppearanceRuntime()
const { state, tr, en } = useAppearance()
const agenda = ref<HTMLElement>()
const form = ref<InstanceType<typeof RegistrationForm>>()
const top = ref<HTMLElement>()
const scrolled = ref(false)
const updateScroll = () => { scrolled.value = window.scrollY > 420 }
onMounted(() => {
  updateScroll()
  window.addEventListener('scroll', updateScroll, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', updateScroll))

// 仅翻译样例自带文案，活动方提供的标题、简介按原文展示。
const title = computed(() => config.name === '灵感设计节' ? tr(config.name, 'Inspiration Fest') : config.name)
const description = computed(() =>
  config.description === '从字体、交互到城市空间，和一线创作者一起，重新发现日常里的设计。'
    ? tr(config.description, 'Explore type, interaction and urban spaces with the people designing our everyday lives.')
    : config.description
)
watchEffect(() => { document.title = title.value })

// 按同一个起始时刻推算每场议程，日期和时区均以访客设备为准。
const start = eventDate(config.startsAt) ? new Date(config.startsAt) : null
const date = computed(() => start?.toLocaleDateString(state.value.lang, {
  year: 'numeric', month: en.value ? 'short' : 'long', day: 'numeric',
}))
function time(offset: number) {
  if (!start) return tr('待定', 'TBD')
  const moment = new Date(start.getTime() + offset * 60000)
  const next = moment.toDateString() !== start.toDateString()
  return (next ? tr('次日 ', '+1d ') : '') + moment.toLocaleTimeString(state.value.lang, {
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
}
const sessions = computed(() => [
  {
    offset: 0, topic: tr('字体设计', 'Typography'), title: tr('从街头招牌到一套字', 'From street signs to a typeface'),
    intro: tr('拆解手写招牌的笔画，把街区记忆带进字形。', 'Turn hand-painted lettering into a new typeface.'),
    path: 'M3 18 9 4l6 14M5 13h8M16 11q5-2 5 2v5m0-4q-6-1-5 3 1 3 5 0',
  },
  {
    offset: 60, topic: tr('交互工坊', 'Interaction lab'), title: tr('给按钮一点回弹', 'Designing a tactile button'),
    intro: tr('动手调节一条曲线，感受触控反馈的细微差别。', 'Tune a motion curve and feel how a tap changes.'),
    path: 'M10 10l11 5-5 1-1 5zM6 6 4 4m6 1V2M5 10H2m12-4 2-2M6 14l-2 2',
  },
  {
    offset: 120, topic: tr('城市对谈', 'Urban dialogue'), title: tr('谁在设计我们的街角？', 'Who designs our street corners?'),
    intro: tr('从一张长椅聊起，看看公共空间如何改变邻里。', 'See how one bench can change a whole neighborhood.'),
    path: 'M3 21V8l10-5v18m0-12 8 4v8M1 21h22M7 10v1m2-2v1m-2 4v1m2-2v1m8 1v2',
  },
])
function reveal(target?: HTMLElement) {
  if (!target) return
  target.focus({ preventScroll: true })
  const reduced = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--duration')) === 0
  const behavior = reduced ? 'instant' : 'smooth'
  if (target === top.value) window.scrollTo({ top: 0, behavior })
  else target.scrollIntoView({ behavior, block: 'center' })
}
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
    <main ref="top" class="fest-content" tabindex="-1">
      <section class="fest-hero">
        <div class="fest-copy">
          <div class="fest-kicker">DESIGN FEST <span v-if="start">/ &nbsp; {{ start.getFullYear() }}</span></div>
          <h1 class="fest-title">{{ title }}</h1>
          <p class="fest-intro">{{ description }}</p>
          <div class="fest-meta">
            <span class="fest-info">
              <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/>
              </svg>
              {{ start ? date + ' · ' + time(0) : tr('活动时间待确认', 'Date to be announced') }}
            </span>
            <span class="fest-info">
              <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="2" y="5" width="14" height="14" rx="3"/><path d="M16 10l6-3v10l-6-3"/>
              </svg>
              {{ tr('线上直播', 'Livestream') }}
            </span>
          </div>
          <div class="fest-actions">
            <button class="fest-cta fest-register" @click="reveal(form?.target)">
              {{ tr('立即报名', 'Register') }}
              <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
            </button>
            <button class="fest-cta fest-schedule" @click="reveal(agenda)">
              {{ tr('查看日程', 'Schedule') }}
              <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </button>
          </div>
        </div>
        <FestivalArt />
      </section>
      <section class="fest-highlights">
        <h2 class="fest-heading">{{ tr('活动亮点', 'Highlights') }}</h2>
        <div class="fest-grid">
          <article v-for="session in sessions" :key="session.offset" class="fest-feature fest-card">
            <svg class="fest-glyph fest-symbol" viewBox="0 0 24 24" aria-hidden="true"><path :d="session.path"/></svg>
            <h3 class="fest-topic">{{ session.topic }}</h3>
            <p class="fest-detail">{{ session.intro }}</p>
          </article>
        </div>
      </section>
      <div class="fest-bottom">
        <section>
          <h2 ref="agenda" class="fest-heading" tabindex="-1">{{ tr('活动日程', 'Schedule') }}</h2>
          <p v-if="start" class="fest-detail">{{ date }} · {{ tr('当地时间', 'Local time') }} ({{ Intl.DateTimeFormat().resolvedOptions().timeZone }})</p>
          <div v-for="session in sessions" :key="session.offset" class="fest-slot">
            <span class="fest-time">{{ time(session.offset) }}</span>
            <div><small class="fest-category">{{ session.topic }}</small><h3 class="fest-talk">{{ session.title }}</h3></div>
          </div>
        </section>
        <RegistrationForm ref="form" />
      </div>
    </main>
    <footer class="fest-footer">{{ tr('设计现场', 'Design Live') }} · {{ title }}</footer>
    <button v-if="scrolled" class="icon-btn fest-up" :aria-label="tr('回到顶部', 'Back to top')"
      :data-hint="tr('回到顶部', 'Back to top')" @click="reveal(top)">
      <svg class="fest-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>
    </button>
  </div>
</template>
`,
  'src/components/RegistrationForm.vue': String.raw`<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import config from '../template-config.json'
import { registrationLink } from '../event'
import { useAppearance } from '../composables/useAppearance'

const { tr } = useAppearance()
const href = registrationLink(config.registrationUrl)
const nameField = ref<HTMLInputElement>()
const emailField = ref<HTMLInputElement>()
const success = ref<HTMLParagraphElement>()
const attempted = ref(false)
const registered = ref(false)
const guest = ref('')
const email = ref('')
const nameError = computed(() => attempted.value && !guest.value.trim())
const emailError = computed(() => attempted.value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.value.trim()))
defineExpose({ target: computed(() => registered.value ? success.value : nameField.value) })

async function register() {
  attempted.value = true
  if (nameError.value || emailError.value) {
    await nextTick()
    const invalid = nameError.value ? nameField : emailField
    invalid.value?.focus()
    return
  }
  registered.value = true
  guest.value = ''
  email.value = ''
  await nextTick()
  success.value?.focus()
}
</script>

<template>
  <section class="fest-card fest-booking">
    <h2 class="fest-heading">{{ tr('模拟报名', 'Practice registration') }}</h2>
    <p v-if="registered" ref="success" class="fest-success" tabindex="-1" role="status">
      {{ tr('演示报名完成。未提交个人信息，刷新后重置。', 'Demo complete. Nothing was sent. Reload to reset.') }}
    </p>
    <form v-else class="fest-form" novalidate @submit.prevent="register">
      <p class="fest-detail">{{ tr('仅供体验，不会提交或保存个人信息。', 'This demo sends and stores no personal data.') }}</p>
      <label class="fest-label" for="guest-name">{{ tr('姓名', 'Name') }}
        <input id="guest-name" ref="nameField" v-model="guest" class="fest-input" required maxlength="60" autocomplete="off"
          :aria-invalid="nameError" :aria-describedby="nameError ? 'name-error' : undefined" />
        <span v-if="nameError" id="name-error" role="alert" class="fest-error">{{ tr('请填写姓名', 'Enter your name') }}</span>
      </label>
      <label class="fest-label" for="guest-email">{{ tr('电子邮箱', 'Email') }}
        <input id="guest-email" ref="emailField" v-model="email" class="fest-input" required type="email" maxlength="254" autocomplete="off"
          :aria-invalid="emailError" :aria-describedby="emailError ? 'email-error' : undefined" />
        <span v-if="emailError" id="email-error" role="alert" class="fest-error">{{ tr('请输入有效邮箱', 'Enter a valid email address') }}</span>
      </label>
      <button class="fest-cta" type="submit">{{ tr('确认模拟报名', 'Confirm demo registration') }}</button>
    </form>
    <a v-if="href" class="fest-link" :href="href" target="_blank" rel="noopener noreferrer">{{ tr('前往正式报名页面', 'Go to official registration') }} ↗</a>
    <p v-else class="fest-detail">{{ tr('报名链接暂不可用，请联系主办方。', 'Registration link unavailable. Contact the organizer.') }}</p>
  </section>
</template>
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
  'src/event.css': `@import './appearance.css';

.fest {
  --section-gap: calc(var(--space) * .8);
  --card-pad: clamp(1.25rem, var(--space) * .43, 2.4rem);
  --tint: color-mix(in srgb, var(--yk-primary) 10%, var(--surface));
}
.fest-bar, .fest-content, .fest-footer {
  width: min(var(--yk-content), 100% - 2 * var(--gutter));
  margin-inline: auto;
}
.fest-head {
  background: var(--panel);
  backdrop-filter: var(--frost);
  border-bottom: 1px solid var(--line);
}
.fest-bar, .fest-brand, .fest-actions, .fest-info, .fest-meta, .fest-cta, .fest-kicker, .fest-slot {
  display: flex;
  align-items: center;
  gap: .65rem;
}
.fest-bar { min-height: 4.5rem; }
.fest-brand { font-size: 1.2rem; font-weight: 750; margin-right: auto; gap: .4rem; }
.fest-logo { color: var(--yk-primary); width: 2.2rem; height: 2.2rem; flex: none; }
.fest-lang { width: 44px; height: 44px; font-size: .92rem; font-weight: 700; }
.fest-lang:hover, .fest-link:hover { color: var(--brand); text-decoration: underline; }
.fest-hero { display: grid; gap: 1.15rem; padding-block: var(--section-gap) 1rem; align-items: center; }
.fest-copy { container-type: inline-size; min-width: 0; }
.fest-kicker { color: var(--brand); font-size: .82rem; font-weight: 800; letter-spacing: .15em; }
.fest-kicker::before { content: ''; width: 2rem; height: 2px; background: currentColor; }
.fest-title {
  margin: 1rem 0;
  font-size: clamp(2.5rem, 15cqi, 5.75rem);
  text-wrap: balance;
  line-height: 1.12;
  letter-spacing: -.045em;
}
:lang(en).fest-title { font-size: clamp(2.4rem, 14cqi, 5rem); }
.fest-intro { margin: 0; color: var(--muted); line-height: 1.85; font-size: clamp(1rem, 3.7cqi, 1.23rem); max-width: 27em; white-space: pre-wrap; }
.fest-meta { flex-wrap: wrap; gap: .6rem 1.25rem; margin-block: 1.35rem 1.8rem; }
.fest-info { font-size: .91rem; gap: .45rem; font-weight: 560; }
.fest-glyph { width: 1.2rem; height: 1.2rem; flex: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.75; fill: none; }
.fest-info .fest-glyph { color: var(--brand); }
.fest-actions { gap: .85rem; flex-wrap: wrap; }
.fest-cta {
  min-height: 3.15rem;
  justify-content: center;
  padding: .6rem 1.55rem;
  background: var(--fill);
  color: white;
  font-weight: 650;
  border-radius: var(--radius);
  transition: transform var(--duration) var(--ease), box-shadow var(--duration) var(--ease);
}
[data-visual-style='vibrant'] .fest-cta:not(.fest-schedule) {
  background: linear-gradient(110deg, var(--fill), color-mix(in srgb, var(--fill) 84%, var(--yk-secondary)));
  box-shadow: 0 6px 16px -5px color-mix(in srgb, var(--yk-primary) 55%, transparent);
}
.fest-schedule { color: var(--ink); background: var(--panel); border: 1px solid var(--line); }
.fest-cta:hover { transform: translateY(var(--lift)); }
.fest-cta:active { transform: translateY(calc(-.5 * var(--lift))); }
.fest-art { width: 100%; max-width: 36rem; justify-self: center; display: block; }
.fest-highlights { padding-block: 1.5rem var(--section-gap); border-top: 1px solid var(--line); }
.fest-heading { font-size: 1.65rem; line-height: 1.35; letter-spacing: -.025em; margin: 0 0 1.2rem; }
.fest-grid, .fest-bottom, .fest-form, .fest-label { display: grid; gap: 1rem; }
.fest-card { background: var(--panel); backdrop-filter: var(--frost); box-shadow: var(--shadow); border-radius: calc(var(--radius) * 1.5); border: 1px solid var(--line); padding: var(--card-pad); }
.fest-feature { display: grid; align-items: center; grid-template-columns: auto 1fr; gap: .8rem; }
.fest-symbol { width: 2.6rem; height: 2.6rem; padding: .55rem; color: var(--brand); background: var(--tint); border-radius: var(--radius); }
.fest-feature:nth-child(2) .fest-symbol { color: #067670; background: #ccfaf1; }
.fest-feature:nth-child(3) .fest-symbol { color: #b74b19; background: #ffead8; }
.fest-topic, .fest-talk { font-size: 1.18rem; margin: 0; line-height: 1.45; }
.fest-detail { grid-column: 1 / -1; margin: 0; color: var(--muted); font-size: .96rem; }
.fest-bottom { gap: var(--section-gap); margin-bottom: var(--section-gap); align-items: start; }
.fest-slot { border-block-end: 1px solid var(--line); padding-block: 1.25rem; gap: 1.5rem; }
.fest-time { color: var(--brand); font-weight: 700; font-size: 1.25rem; font-variant-numeric: tabular-nums; }
.fest-category { color: var(--muted); }
.fest-label { gap: .4rem; font-size: .93rem; font-weight: 600; }
.fest-input { border: 1px solid color-mix(in srgb, var(--ink) 32%, transparent); background: var(--surface); padding: .65rem .85rem; font-size: 1rem; font-weight: 400; border-radius: var(--radius); min-width: 0; width: 100%; }
.fest-error { color: #b12a41; }
[data-mode='dark'] .fest-error { color: #ffa0ab; }
.fest-input[aria-invalid='true'] { animation: invalidField var(--duration) var(--ease); }
@keyframes invalidField { 30% { transform: translateX(-4px); } 70% { transform: translateX(4px); } }
.fest-link { display: block; text-align: center; color: var(--brand); font-weight: 600; padding: .75rem; }
.fest-booking { min-width: 0; }
.fest-intro, .fest-detail { text-wrap: balance; }
.fest-up { background: var(--surface); z-index: 2; position: fixed; bottom: calc(1rem + env(safe-area-inset-bottom)); right: 1rem; box-shadow: var(--shadow); }
.fest-up::after { top: auto; bottom: calc(100% + .4rem); }
.fest-form, .fest-label { grid-template-columns: minmax(0, 1fr); }
.fest-footer { padding-block: 1.5rem calc(1.5rem + env(safe-area-inset-bottom)); color: var(--muted); border-top: 1px solid var(--line); font-size: .95rem; }
@media (min-width: 52rem) {
  .fest-hero { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); padding-block: var(--section-gap); gap: 2rem; }
  .fest-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .fest-feature { align-content: start; }
  .fest-bottom { grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); }
  .fest-highlights { padding-top: 2.25rem; }
}
@media (min-width: 68rem) {
  [data-layout='sidebar'] .fest { --bar: 13rem; }
  [data-layout='rail'] .fest { --bar: 72px; }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest { padding-left: var(--bar); }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-head {
    position: fixed; inset: 0 auto 0 0; width: var(--bar); border-right: 1px solid var(--line);
  }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-bar {
    width: 100%; height: 100%; flex-direction: column; padding-block: 1.5rem;
  }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-brand { margin: 0 0 auto; }
  :is([data-layout='rail'], [data-layout='sidebar']) .fest-bar .appearance-btn::after {
    left: calc(100% + 10px); right: auto; top: 0;
  }
  [data-layout='rail'] .fest-wordmark { display: none; }
}
@media (max-width: 32rem) {
  .fest-actions { gap: .65rem; }
  .fest-cta { flex: 1 0 auto; padding-inline: .75rem; }
  .fest-info { font-size: .86rem; }
  .fest-bar { min-height: 4.25rem; }
  .fest-art { max-height: 16rem; }
}
`,
  'README.md': `# H5 活动专题

执行 pnpm install、pnpm dev 本地预览，pnpm build 检查类型并构建 dist。

公开活动信息写在 src/template-config.json，请勿填入凭证。开始时间须含 ISO 时区，页面自动换算访客当地时间。演示议程和样例中英对照在 src/App.vue，自定义标题与简介保持原文。

模拟报名只在当前页面校验，不收集或提交信息。正式报名链接须为不含账号密码的 HTTP(S) 地址。外观和语言偏好保存在当前浏览器。
`,
};
