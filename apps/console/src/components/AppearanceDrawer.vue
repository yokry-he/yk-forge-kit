<script setup lang="ts">
import { computed } from 'vue';
import { PALETTE_SWATCHES, THEME_ALLOWED, type ThemePalette, type ThemeState } from '../theme/theme';
import { useTheme } from '../theme/useTheme';
import { useI18n } from '../i18n/useI18n';
import { showToast } from '../toast/toast';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();
const { theme, patch, reset } = useTheme();
const { t, setLocale } = useI18n();

const palettes = THEME_ALLOWED.palette;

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
        <section class="theme-section">
          <h3>{{ t('theme.mode') }}</h3>
          <div class="seg">
            <button v-for="mode in THEME_ALLOWED.mode" :key="mode" type="button" :class="{ 'is-active': theme.mode === mode }" @click="set('mode', mode)">{{ t(`theme.mode.${mode}`) }}</button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.palette') }}</h3>
          <div class="palette-grid">
            <button v-for="id in palettes" :key="id" type="button" class="palette-btn" :class="{ 'is-active': theme.palette === id }" @click="set('palette', id as ThemePalette)">
              <span class="swatch" :style="{ background: PALETTE_SWATCHES[id].primary }" />
              {{ t(`pal.${id}`) }}
            </button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.layout') }}</h3>
          <div class="seg">
            <button v-for="layout in THEME_ALLOWED.layout" :key="layout" type="button" :class="{ 'is-active': theme.layout === layout }" @click="set('layout', layout)">{{ t(`theme.layout.${layout}`) }}</button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.width') }}</h3>
          <div class="seg">
            <button v-for="width in THEME_ALLOWED.width" :key="width" type="button" :class="{ 'is-active': theme.width === width }" @click="set('width', width)">{{ t(`theme.width.${width}`) }}</button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.radius') }}</h3>
          <div class="seg">
            <button v-for="radius in THEME_ALLOWED.radius" :key="radius" type="button" :class="{ 'is-active': theme.radius === radius }" @click="set('radius', radius)">{{ t(`theme.radius.${radius}`) }}</button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.density') }}</h3>
          <div class="seg">
            <button v-for="density in THEME_ALLOWED.density" :key="density" type="button" :class="{ 'is-active': theme.density === density }" @click="set('density', density)">{{ t(`theme.density.${density}`) }}</button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.surface') }}</h3>
          <div class="seg">
            <button v-for="surface in THEME_ALLOWED.surface" :key="surface" type="button" :class="{ 'is-active': theme.surface === surface }" @click="set('surface', surface)">{{ t(`theme.surface.${surface}`) }}</button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.motion') }}</h3>
          <div class="seg">
            <button v-for="motion in THEME_ALLOWED.motion" :key="motion" type="button" :class="{ 'is-active': theme.motion === motion }" @click="set('motion', motion)">{{ t(`theme.motion.${motion}`) }}</button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.font') }}</h3>
          <div class="seg">
            <button v-for="scale in THEME_ALLOWED.fontScale" :key="scale" type="button" :class="{ 'is-active': theme.fontScale === scale }" @click="set('fontScale', scale)">{{ t(`theme.font.${scale}`) }}</button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.lang') }}</h3>
          <div class="seg">
            <button v-for="lang in THEME_ALLOWED.lang" :key="lang" type="button" :class="{ 'is-active': theme.lang === lang }" @click="set('lang', lang)">{{ t(`lang.${lang}`) }}</button>
          </div>
        </section>
        <section class="theme-section">
          <h3>{{ t('theme.preview') }}</h3>
          <p class="intro">{{ preview }}</p>
        </section>
      </div>
    </aside>
  </div>
</template>
