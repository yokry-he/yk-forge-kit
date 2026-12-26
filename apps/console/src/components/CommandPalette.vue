<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { listProjectTemplates } from '@forgekit/project-core';
import { listProjects } from '../api/projects';
import { useI18n } from '../i18n/useI18n';
import { useTheme } from '../theme/useTheme';
import { showToast } from '../toast/toast';
import type { Locale } from '../i18n/messages';

const props = defineProps<{ open: boolean; origin?: { x: number; y: number } | null }>();
const emit = defineEmits<{ close: [] }>();
const router = useRouter();
const { t, setLocale } = useI18n();
const { patch, reset } = useTheme();
const query = ref('');
const active = ref(0);
const input = ref<HTMLInputElement | null>(null);
const projects = ref<{ slug: string; name: string; template: string }[]>([]);

interface CommandItem { id: string; group: string; label: string; hint?: string; run: () => void }

const commands = computed<CommandItem[]>(() => {
  const items: CommandItem[] = [
    { id: 'nav-projects', group: t('cmd.nav'), label: t('nav.projects'), run: () => { void router.push('/projects'); } },
    { id: 'nav-create', group: t('cmd.nav'), label: t('nav.create'), run: () => { void router.push('/projects/new'); } },
    { id: 'nav-beginner', group: t('cmd.nav'), label: t('projects.beginner'), run: () => { void router.push('/projects/new/beginner'); } },
    { id: 'nav-assets', group: t('cmd.nav'), label: t('nav.assets'), run: () => { void router.push('/assets'); } },
    { id: 'nav-account', group: t('cmd.nav'), label: t('nav.account'), run: () => { void router.push('/auth/login'); } },
    { id: 'theme-light', group: t('cmd.theme'), label: t('cmd.light'), run: () => { patch({ mode: 'light' }); showToast(t('toast.themeSaved')); } },
    { id: 'theme-dark', group: t('cmd.theme'), label: t('cmd.dark'), run: () => { patch({ mode: 'dark' }); showToast(t('toast.themeSaved')); } },
    { id: 'theme-system', group: t('cmd.theme'), label: t('cmd.system'), run: () => { patch({ mode: 'system' }); showToast(t('toast.themeSaved')); } },
    { id: 'lang-zh', group: t('cmd.theme'), label: t('cmd.zh'), run: () => { setLocale('zh-CN'); showToast(t('toast.langSaved')); } },
    { id: 'lang-en', group: t('cmd.theme'), label: t('cmd.en'), run: () => { setLocale('en' as Locale); showToast(t('toast.langSaved')); } },
    { id: 'lang-ja', group: t('cmd.theme'), label: t('cmd.ja'), run: () => { setLocale('ja'); showToast(t('toast.langSaved')); } },
    { id: 'theme-reset', group: t('cmd.theme'), label: t('cmd.resetTheme'), run: () => { reset(); showToast(t('toast.reset')); } },
  ];
  for (const template of listProjectTemplates()) {
    items.push({
      id: `tpl-${template.id}`,
      group: t('cmd.templates'),
      label: template.name,
      hint: template.id,
      run: () => { void router.push('/projects/new'); },
    });
  }
  for (const project of projects.value) {
    items.push({
      id: `prj-${project.slug}`,
      group: t('cmd.projects'),
      label: project.name,
      hint: project.template,
      run: () => { void router.push(`/projects/${encodeURIComponent(project.slug)}`); },
    });
  }
  const q = query.value.trim().toLowerCase();
  return q ? items.filter((item) => `${item.label} ${item.hint ?? ''} ${item.group}`.toLowerCase().includes(q)) : items;
});

async function loadProjects(): Promise<void> {
  try { projects.value = await listProjects(); }
  catch { projects.value = []; }
}

function run(item: CommandItem | undefined): void {
  if (!item) return;
  item.run();
  emit('close');
}

function onKey(event: KeyboardEvent): void {
  if (!props.open) return;
  if (event.key === 'Escape') { event.preventDefault(); emit('close'); }
  if (event.key === 'ArrowDown') { event.preventDefault(); active.value = Math.min(commands.value.length - 1, active.value + 1); }
  if (event.key === 'ArrowUp') { event.preventDefault(); active.value = Math.max(0, active.value - 1); }
  if (event.key === 'Enter') { event.preventDefault(); run(commands.value[active.value]); }
}

watch(() => props.open, async (open) => {
  if (!open) return;
  query.value = '';
  active.value = 0;
  await loadProjects();
  await nextTick();
  input.value?.focus();
});
watch(query, () => { active.value = 0; });
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <div v-if="open" class="cmd-root" data-testid="command-palette">
    <div class="cmd-backdrop" @click="emit('close')" />
    <div
      class="cmd-dialog"
      role="dialog"
      aria-modal="true"
      :aria-label="t('cmd.title')"
      :style="origin ? { '--origin-x': `${origin.x}px`, '--origin-y': `${origin.y}px` } : undefined"
    >
      <header><h2>{{ t('cmd.title') }}</h2><button type="button" class="icon-btn" :aria-label="t('theme.close')" @click="emit('close')">×</button></header>
      <input ref="input" v-model="query" class="cmd-input" :placeholder="t('cmd.placeholder')" />
      <div class="cmd-list">
        <p v-if="!commands.length" class="cmd-empty">{{ t('cmd.empty') }}</p>
        <button
          v-for="(item, index) in commands"
          :key="item.id"
          type="button"
          class="cmd-item"
          :class="{ 'is-active': index === active }"
          @mouseenter="active = index"
          @click="run(item)"
        >
          <span>{{ item.label }}</span>
          <span class="cmd-hint">{{ item.hint || item.group }}</span>
        </button>
      </div>
      <div class="cmd-foot"><span>{{ t('cmd.hintMove') }}</span><span>{{ t('cmd.hintEnter') }}</span><span>{{ t('cmd.hintEsc') }}</span></div>
    </div>
  </div>
</template>
