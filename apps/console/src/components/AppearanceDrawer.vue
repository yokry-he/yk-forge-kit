<script setup lang="ts">
import { computed, ref } from 'vue';
import { PALETTE_SWATCHES, THEME_ALLOWED, type ThemeFontScale, type ThemePalette, type ThemeState } from '../theme/theme';
import { useTheme } from '../theme/useTheme';
import { useI18n } from '../i18n/useI18n';
import { showToast } from '../toast/toast';
import SlidingSegment from './SlidingSegment.vue';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();
const { theme, patch, reset } = useTheme();
const { t, setLocale } = useI18n();

const palettes = THEME_ALLOWED.palette;
const fontStops: ThemeFontScale[] = ['sm', 'md', 'lg'];
const fontPercents: Record<ThemeFontScale, string> = { sm: '92%', md: '100%', lg: '108%' };
const dragging = ref(false);

const modeOptions = computed(() => THEME_ALLOWED.mode.map((id) => ({ id, label: t(`theme.mode.${id}`) })));
const widthOptions = computed(() => THEME_ALLOWED.width.map((id) => ({ id, label: t(`theme.width.${id}`) })));
const densityOptions = computed(() => THEME_ALLOWED.density.map((id) => ({ id, label: t(`theme.density.${id}`) })));
const motionOptions = computed(() => THEME_ALLOWED.motion.map((id) => ({ id, label: t(`theme.motion.${id}`) })));
const fontIndex = computed(() => fontStops.indexOf(theme.fontScale));

function set<K extends keyof ThemeState>(key: K, value: ThemeState[K]): void {
  patch({ [key]: value } as Partial<ThemeState>);
  if (key === 'lang') {
    setLocale(value as ThemeState['lang']);
    showToast(t('toast.langSaved'));
  } else {
    showToast(t('toast.themeSaved'));
  }
}

function restore(): void {
  reset();
  showToast(t('toast.reset'));
}

function setFontFromClientX(track: HTMLElement, clientX: number): void {
  const rect = track.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const next = fontStops[Math.round(ratio * (fontStops.length - 1))] ?? 'md';
  if (next !== theme.fontScale) set('fontScale', next);
}

function onFontPointerDown(event: PointerEvent): void {
  const track = event.currentTarget as HTMLElement;
  dragging.value = true;
  track.setPointerCapture(event.pointerId);
  setFontFromClientX(track, event.clientX);
}

function onFontPointerMove(event: PointerEvent): void {
  if (!dragging.value) return;
  setFontFromClientX(event.currentTarget as HTMLElement, event.clientX);
}

function onFontPointerUp(): void {
  dragging.value = false;
}

function onLangChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (value === 'zh-CN' || value === 'en' || value === 'ja') set('lang', value);
}

const preview = computed(() => `${t(`theme.mode.${theme.mode}`)} · ${t(`pal.${theme.palette}`)} · ${t(`theme.layout.${theme.layout}`)}`);
</script>

<template>
  <div v-if="open" class="theme-drawer-root" data-testid="appearance-drawer">
    <div class="theme-backdrop" @click="emit('close')" />
    <aside class="theme-drawer" role="dialog" aria-modal="true" :aria-label="t('theme.title')">
      <header>
        <h2>{{ t('theme.title') }}</h2>
        <div>
          <button type="button" class="subtle-button" @click="restore">{{ t('theme.reset') }}</button>
          <button type="button" class="icon-btn" :aria-label="t('theme.close')" @click="emit('close')">×</button>
        </div>
      </header>
      <div class="theme-body">
        <section class="theme-group">
          <h3 class="theme-group-title">{{ t('theme.group.color') }}</h3>
          <div class="theme-section">
            <h4>{{ t('theme.mode') }}</h4>
            <SlidingSegment :model-value="theme.mode" :options="modeOptions" :label="t('theme.mode')" @update:model-value="set('mode', $event as ThemeState['mode'])">
              <template #icon="{ id }">
                <svg v-if="id === 'light'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
                <svg v-else-if="id === 'dark'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 19h8"/></svg>
              </template>
            </SlidingSegment>
          </div>
          <div class="theme-section">
            <h4>{{ t('theme.palette') }}</h4>
            <div class="palette-grid">
              <button v-for="id in palettes" :key="id" type="button" class="palette-card" :class="{ 'is-active': theme.palette === id }" :aria-pressed="theme.palette === id" @click="set('palette', id as ThemePalette)">
                <span class="palette-swatch" :style="{ background: `linear-gradient(135deg, ${PALETTE_SWATCHES[id].primary}, ${PALETTE_SWATCHES[id].accent})` }" />
                <span>{{ t(`pal.${id}`) }}</span>
              </button>
            </div>
          </div>
        </section>

        <section class="theme-group">
          <h3 class="theme-group-title">{{ t('theme.group.layout') }}</h3>
          <div class="theme-section">
            <h4>{{ t('theme.layout') }}</h4>
            <div class="choice-grid" role="radiogroup" :aria-label="t('theme.layout')">
              <button v-for="layout in THEME_ALLOWED.layout" :key="layout" type="button" class="preview-card" role="radio" :aria-checked="theme.layout === layout" :aria-label="t(`theme.layout.${layout}`)" :class="{ 'is-active': theme.layout === layout }" @click="set('layout', layout)">
                <span class="wire" :data-layout="layout" aria-hidden="true">
                  <i class="wire-side" /><i class="wire-top" /><i class="wire-main" />
                </span>
                <span class="preview-label">{{ t(`theme.layout.${layout}`) }}</span>
                <span v-if="theme.layout === layout" class="check-badge" aria-hidden="true">✓</span>
              </button>
            </div>
          </div>
          <div class="theme-section">
            <h4>{{ t('theme.width') }}</h4>
            <SlidingSegment :model-value="theme.width" :options="widthOptions" :label="t('theme.width')" @update:model-value="set('width', $event as ThemeState['width'])">
              <template #icon="{ id }">
                <svg v-if="id === 'centered'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6" y="5" width="12" height="14" rx="1.5"/><path d="M3 12h2M19 12h2"/></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="1.5"/></svg>
              </template>
            </SlidingSegment>
          </div>
        </section>

        <section class="theme-group">
          <h3 class="theme-group-title">{{ t('theme.group.feel') }}</h3>
          <div class="theme-section">
            <h4>{{ t('theme.radius') }}</h4>
            <div class="choice-grid" role="radiogroup" :aria-label="t('theme.radius')">
              <button v-for="radius in THEME_ALLOWED.radius" :key="radius" type="button" class="preview-card" role="radio" :aria-checked="theme.radius === radius" :aria-label="t(`theme.radius.${radius}`)" :class="{ 'is-active': theme.radius === radius }" @click="set('radius', radius)">
                <span class="radius-specimen" :data-radius="radius" aria-hidden="true" />
                <span class="preview-label">{{ t(`theme.radius.${radius}`) }}</span>
                <span v-if="theme.radius === radius" class="check-badge" aria-hidden="true">✓</span>
              </button>
            </div>
          </div>
          <div class="theme-section">
            <h4>{{ t('theme.density') }}</h4>
            <SlidingSegment :model-value="theme.density" :options="densityOptions" :label="t('theme.density')" @update:model-value="set('density', $event as ThemeState['density'])">
              <template #icon="{ id }">
                <svg v-if="id === 'compact'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 8h14M5 12h14M5 16h14"/></svg>
                <svg v-else-if="id === 'comfortable'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 6h14M5 12h14M5 18h14"/></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 7h14M5 12h14M5 17h14"/></svg>
              </template>
            </SlidingSegment>
          </div>
          <div class="theme-section">
            <h4>{{ t('theme.surface') }}</h4>
            <div class="choice-grid" role="radiogroup" :aria-label="t('theme.surface')">
              <button v-for="surface in THEME_ALLOWED.surface" :key="surface" type="button" class="preview-card" role="radio" :aria-checked="theme.surface === surface" :aria-label="t(`theme.surface.${surface}`)" :class="{ 'is-active': theme.surface === surface }" @click="set('surface', surface)">
                <span class="surface-tile" :data-surface="surface" aria-hidden="true" />
                <span class="preview-label">{{ t(`theme.surface.${surface}`) }}</span>
                <span v-if="theme.surface === surface" class="check-badge" aria-hidden="true">✓</span>
              </button>
            </div>
          </div>
          <div class="theme-section">
            <h4>{{ t('theme.motion') }}</h4>
            <SlidingSegment :model-value="theme.motion" :options="motionOptions" :label="t('theme.motion')" @update:model-value="set('motion', $event as ThemeState['motion'])">
              <template #icon="{ id }">
                <svg v-if="id === 'spring'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 16c3-8 5 4 8-4s5 4 8-4"/></svg>
                <svg v-else-if="id === 'subtle'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 14c4-3 6 3 10 0s4-2 6-1"/></svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 12h14"/><path d="M8 8l-3 4 3 4M16 8l3 4-3 4"/></svg>
              </template>
            </SlidingSegment>
          </div>
          <div class="theme-section">
            <h4>{{ t('theme.font') }}</h4>
            <div class="font-slider">
              <span class="font-a is-sm" aria-hidden="true">A</span>
              <div
                class="font-track"
                role="slider"
                tabindex="0"
                :aria-label="t('theme.font')"
                :aria-valuemin="0"
                :aria-valuemax="2"
                :aria-valuenow="fontIndex"
                :aria-valuetext="`${t(`theme.font.${theme.fontScale}`)} ${fontPercents[theme.fontScale]}`"
                @pointerdown="onFontPointerDown"
                @pointermove="onFontPointerMove"
                @pointerup="onFontPointerUp"
                @keydown.left.prevent="set('fontScale', fontStops[Math.max(0, fontIndex - 1)]!)"
                @keydown.right.prevent="set('fontScale', fontStops[Math.min(2, fontIndex + 1)]!)"
              >
                <span class="font-fill" :style="{ width: `${fontIndex * 50}%` }" />
                <button v-for="(stop, i) in fontStops" :key="stop" type="button" class="font-stop" :class="{ 'is-active': theme.fontScale === stop }" :style="{ left: `${i * 50}%` }" :aria-label="t(`theme.font.${stop}`)" @click.stop="set('fontScale', stop)" />
                <span class="font-thumb" :style="{ left: `${fontIndex * 50}%` }" />
              </div>
              <span class="font-a is-lg" aria-hidden="true">A</span>
              <span class="font-badge">{{ fontPercents[theme.fontScale] }}</span>
            </div>
            <div class="font-scale-labels"><span>{{ t('theme.font.sm') }}</span><span>{{ t('theme.font.md') }}</span><span>{{ t('theme.font.lg') }}</span></div>
          </div>
        </section>

        <section class="theme-group">
          <h3 class="theme-group-title">{{ t('theme.group.language') }}</h3>
          <div class="theme-section">
            <h4>{{ t('theme.lang') }}</h4>
            <label class="lang-select">
              <span class="lang-code">{{ t(`lang.code.${theme.lang}`) }}</span>
              <select data-testid="appearance-lang" :aria-label="t('theme.lang')" :value="theme.lang" @change="onLangChange">
                <option v-for="lang in THEME_ALLOWED.lang" :key="lang" :value="lang">{{ t(`lang.code.${lang}`) }} · {{ t(`lang.${lang}`) }}</option>
              </select>
            </label>
          </div>
        </section>

        <section class="theme-section">
          <h4>{{ t('theme.preview') }}</h4>
          <p class="intro">{{ preview }}</p>
        </section>
      </div>
    </aside>
  </div>
</template>
