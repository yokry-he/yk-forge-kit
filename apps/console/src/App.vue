<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import { ElConfigProvider } from 'element-plus';
import type { HealthResponse } from '@forgekit/contracts';
import { authSession, oidcEnabled, restoreSession } from './auth/session';
import { requiresOidcProjectAccess } from './auth/return-path';
import { useI18n } from './i18n/useI18n';
import { useTheme } from './theme/useTheme';
import AppearanceDrawer from './components/AppearanceDrawer.vue';
import CommandPalette from './components/CommandPalette.vue';
import ToastStack from './components/ToastStack.vue';

const route = useRoute();
const router = useRouter();
const { t, elementLocale, locale, setLocale } = useI18n();
const { theme, patch, scheme } = useTheme();
const apiOnline = ref(false);
const appearanceOpen = ref(false);
const commandOpen = ref(false);
const commandOrigin = ref<{ x: number; y: number } | null>(null);
const mobileNav = ref(false);
const langOpen = ref(false);

const pageName = computed(() => {
  if (route.path.startsWith('/auth/')) return t('page.account');
  if (route.path === '/assets') return t('page.assets');
  if (route.path === '/projects/new' || route.path === '/projects/new/beginner') return t('page.create');
  if (route.path === '/projects') return t('page.projects');
  if (route.name === 'project-builds') return t('page.builds');
  if (route.name === 'project-build') return t('page.build');
  return t('page.detail');
});

watch(authSession, (next, previous) => {
  if (oidcEnabled && previous && !next && requiresOidcProjectAccess(route.path)) {
    void router.replace({ path: '/auth/login', query: { returnTo: route.fullPath } });
  }
});

function openCommand(event?: Event): void {
  const target = event?.currentTarget;
  if (target instanceof HTMLElement) {
    const rect = target.getBoundingClientRect();
    commandOrigin.value = { x: rect.left + rect.width / 2, y: rect.top };
  }
  commandOpen.value = true;
}

function onGlobalKey(event: KeyboardEvent): void {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    commandOpen.value = !commandOpen.value;
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onGlobalKey);
  try { await restoreSession(); } catch { /* Login screen remains available if restore fails. */ }
  try {
    const response = await fetch('/api/v1/health', { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return;
    const health = await response.json() as HealthResponse;
    apiOnline.value = health.status === 'ok';
  } catch { /* Local planning views remain usable without the API. */ }
});
onUnmounted(() => window.removeEventListener('keydown', onGlobalKey));
</script>

<template>
  <ElConfigProvider :locale="elementLocale">
    <div class="layout">
      <div v-if="theme.visualStyle === 'wallpaper'" class="wallpaper-layer" aria-hidden="true" />
      <div class="side-scrim" :class="{ 'is-visible': mobileNav }" @click="mobileNav = false" />
      <aside class="sidebar" :class="{ 'is-mobile-open': mobileNav }">
        <div class="sidebar-inner">
          <div class="side-brand">
            <span class="brand-mark">YK</span>
            <span class="brand-text"><span class="brand-name">YKForgeKit</span><span class="brand-sub">{{ t('brand.workspace') }}</span></span>
          </div>
          <nav class="side-nav">
            <div class="menu-title">{{ t('nav.workspace') }}</div>
            <RouterLink to="/projects/new" data-testid="nav-create" class="menu" active-class="active" :data-tip="t('nav.create')" @click="mobileNav = false"><span>◈</span><span class="nav-label">{{ t('nav.create') }}</span></RouterLink>
            <RouterLink to="/projects" data-testid="nav-projects" class="menu" active-class="active" :data-tip="t('nav.projects')" @click="mobileNav = false"><span>▦</span><span class="nav-label">{{ t('nav.projects') }}</span></RouterLink>
            <RouterLink to="/assets" data-testid="nav-assets" class="menu" active-class="active" :data-tip="t('nav.assets')" @click="mobileNav = false"><span>◫</span><span class="nav-label">{{ t('nav.assets') }}</span></RouterLink>
            <RouterLink to="/auth/login" data-testid="nav-account" class="menu" active-class="active" :data-tip="t('nav.account')" @click="mobileNav = false"><span>◇</span><span class="nav-label">{{ t('nav.account') }}</span> <small>{{ authSession ? t('nav.loggedIn') : oidcEnabled ? t('nav.login') : t('nav.local') }}</small></RouterLink>
          </nav>
          <div class="side-status">{{ apiOnline ? t('nav.apiOnline') : t('nav.apiLocal') }}</div>
        </div>
      </aside>
      <main class="main">
        <header class="topbar">
          <button type="button" class="menu-btn" :aria-label="t('nav.menu')" @click="mobileNav = true">☰</button>
          <RouterLink class="topbar-brand" to="/projects"><span class="brand-mark">YK</span> YKForgeKit</RouterLink>
          <nav class="topnav" :aria-label="t('nav.workspace')">
            <RouterLink to="/projects/new" class="topnav-btn" active-class="active">{{ t('nav.create') }}</RouterLink>
            <RouterLink to="/projects" class="topnav-btn" active-class="active">{{ t('nav.projects') }}</RouterLink>
            <RouterLink to="/assets" class="topnav-btn" active-class="active">{{ t('nav.assets') }}</RouterLink>
            <RouterLink to="/auth/login" class="topnav-btn" active-class="active">{{ t('nav.account') }}</RouterLink>
          </nav>
          <span>{{ t('header.workspace') }}</span> <span class="crumb-muted">/ {{ pageName }}</span>
          <div class="hdr-controls">
            <button type="button" class="cmd-trigger" data-testid="command-trigger" :aria-label="t('header.command')" @click="openCommand">
              <span class="cmd-label">{{ t('header.command') }}</span><kbd>⌘K</kbd>
            </button>
            <div>
              <button type="button" class="lang-btn" data-testid="lang-switch" :aria-label="t('header.language')" :aria-expanded="langOpen" @click="langOpen = !langOpen">{{ t(`lang.short.${locale}`) }}</button>
              <div v-if="langOpen" class="seg" style="position:absolute; margin-top:6px; background:var(--bg-surface); border:1px solid var(--border-subtle); border-radius:var(--radius); padding:6px; z-index:50;">
                <button type="button" @click="setLocale('zh-CN'); langOpen = false">{{ t('lang.zh-CN') }}</button>
                <button type="button" @click="setLocale('en'); langOpen = false">{{ t('lang.en') }}</button>
                <button type="button" @click="setLocale('ja'); langOpen = false">{{ t('lang.ja') }}</button>
              </div>
            </div>
            <button type="button" class="icon-btn" :aria-label="scheme === 'dark' ? t('theme.mode.light') : t('theme.mode.dark')" @click="patch({ mode: scheme === 'dark' ? 'light' : 'dark' })">{{ scheme === 'dark' ? '☀' : '☾' }}</button>
            <button type="button" class="theme-open-btn" data-testid="appearance-trigger" :aria-expanded="appearanceOpen" @click="appearanceOpen = true">
              <span class="swatch" :style="{ background: 'var(--primary)', width: '12px', height: '12px', borderRadius: '50%' }" />
              <span class="theme-open-label">{{ t('header.appearance') }}</span>
            </button>
            <b class="early">{{ t('header.early') }}</b>
          </div>
        </header>
        <RouterView />
      </main>
      <AppearanceDrawer :open="appearanceOpen" @close="appearanceOpen = false" />
      <CommandPalette :open="commandOpen" :origin="commandOrigin" @close="commandOpen = false" />
      <ToastStack />
    </div>
  </ElConfigProvider>
</template>
