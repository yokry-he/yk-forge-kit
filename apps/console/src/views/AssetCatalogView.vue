<script setup lang="ts">
import TemplateIdentity from '../components/TemplateIdentity.vue';
import SlidingTabs from '../components/SlidingTabs.vue';
import { getTemplateVisual } from '../utils/template-visuals';
import { computed, ref } from 'vue';
import { emptyAssetLock, listAssets, planAssetInstall } from '@forgekit/asset-core';
import { useI18n } from '../i18n/useI18n';
import { showToast } from '../toast/toast';

const { t } = useI18n();
const assets = listAssets();
const query = ref('');
const target = ref('all');
const selectedId = ref(assets[0]?.id ?? '');
const directory = ref('/path/to/my-app');
const message = ref('');
const openId = ref(assets[0]?.id ?? '');

const tabs = computed(() => [
  { id: 'all', label: t('assets.allTargets') },
  { id: 'vue-web', label: getTemplateVisual('vue-web').shortName },
]);

const filtered = computed(() => assets.filter((asset) => {
  const searchable = [asset.id, asset.name, asset.description, ...asset.provides].join(' ').toLowerCase();
  return searchable.includes(query.value.trim().toLowerCase()) &&
    (target.value === 'all' || asset.target.includes(target.value as 'vue-web'));
}));
const selected = computed(() => filtered.value.find((asset) => asset.id === selectedId.value) ?? filtered.value[0] ?? null);
const examplePlan = computed(() => {
  if (!selected.value) return null;
  return planAssetInstall(selected.value.id, 'vue-web', {
    'src/style.css': 'body { margin: 0; }\n',
    'src/forgekit/theme.css': null,
  }, emptyAssetLock());
});
function shellQuote(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}
const cliCommand = computed(() => selected.value
  ? `node packages/cli/dist/index.js asset plan ${selected.value.id} --dir ${shellQuote(directory.value.trim() || '/path/to/my-app')}`
  : '');
const installCommand = computed(() => cliCommand.value.replace(' asset plan ', ' asset add '));
const upgradePreviewCommand = computed(() => cliCommand.value.replace(' asset plan ', ' asset upgrade ') + ' --dry-run');
const uninstallPreviewCommand = computed(() => cliCommand.value.replace(' asset plan ', ' asset remove ') + ' --dry-run');

async function copy(text: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); message.value = t('assets.copied'); showToast(t('assets.copied')); }
  catch { message.value = t('assets.copyFailed'); showToast(t('assets.copyFailed'), '', 'warn'); }
}
</script>

<template>
  <div class="content assets-page" data-testid="assets-page">
    <div class="eyebrow">{{ t('assets.eyebrow') }}</div>
    <h1>{{ t('assets.title') }}<span>{{ t('assets.titleAccent') }}</span></h1>
    <p class="intro">{{ t('assets.intro') }}</p>

    <div class="asset-toolbar">
      <label class="sr-only" for="asset-search">{{ t('assets.search') }}</label>
      <input id="asset-search" v-model="query" type="search" :placeholder="t('assets.searchPlaceholder')" />
      <label class="sr-only" for="asset-target">{{ t('assets.target') }}</label>
      <select id="asset-target" v-model="target"><option value="all">{{ t('assets.allTargets') }}</option><option value="vue-web">{{ getTemplateVisual('vue-web').shortName }}</option></select>
      <SlidingTabs v-model="target" :tabs="tabs" :label="t('assets.target')" />
    </div>

    <div class="asset-layout">
      <section class="catalog" :aria-label="t('assets.available')">
        <div class="catalog-meta"><strong>{{ t('assets.official') }}</strong><span>{{ t('assets.count', { count: filtered.length }) }}</span></div>
        <div v-for="asset in filtered" :key="asset.id" class="expand-row" :data-open="openId === asset.id">
          <button class="asset-card" :class="{ picked: selected?.id === asset.id }" @click="selectedId = asset.id; openId = openId === asset.id ? '' : asset.id">
            <div class="asset-icon">◈</div>
            <div class="asset-card-content"><div class="asset-title">{{ asset.name }} <small>v{{ asset.version }}</small></div><p>{{ asset.description }}</p><TemplateIdentity v-for="template in asset.target" :key="template" :template="template" short /><span class="asset-tag verified">{{ t('assets.builtin') }}</span></div>
          </button>
          <div class="expand-drawer"><div class="expand-clip"><div class="expand-body">{{ asset.provides.join(' · ') }}</div></div></div>
        </div>
        <div v-if="!filtered.length" class="asset-empty">{{ t('assets.empty') }}</div>
        <div class="roadmap"><strong>{{ t('assets.roadmap') }}</strong><p>{{ t('assets.roadmapItems') }}</p><small>{{ t('assets.roadmapNote') }}</small></div>
      </section>

      <section v-if="selected" class="asset-detail" :aria-label="t('assets.detail')">
        <div class="detail-top"><span class="asset-tag verified">{{ t('assets.builtin') }}</span><span>v{{ selected.version }}</span></div>
        <h2>{{ selected.name }}</h2><p class="detail-desc">{{ selected.description }}</p>
        <dl class="asset-facts">
          <div><dt>{{ t('assets.id') }}</dt><dd><code>{{ selected.id }}</code></dd></div>
          <div><dt>{{ t('assets.compat') }}</dt><dd>{{ selected.target.join(', ') }}</dd></div>
          <div><dt>{{ t('assets.provides') }}</dt><dd>{{ selected.provides.join(', ') }}</dd></div>
          <div><dt>{{ t('assets.deps') }}</dt><dd>{{ selected.dependencies.length ? selected.dependencies.join(', ') : t('assets.none') }}</dd></div>
        </dl>
        <h3>{{ t('assets.previewTitle') }} <small>{{ t('assets.sample') }}</small></h3>
        <div class="change-list"><div v-for="change in examplePlan?.changes" :key="change.path"><span :class="change.action">{{ change.action === 'create' ? '+' : '~' }}</span><code>{{ change.path }}</code></div><div><span class="create">+</span><code>.forgekit/assets.lock.json</code></div></div>
        <p class="asset-help">{{ t('assets.previewHelp') }}</p>
        <label for="project-dir">{{ t('assets.dir') }}</label>
        <input id="project-dir" v-model="directory" spellcheck="false" />
        <div class="asset-actions"><button @click="copy(cliCommand)">{{ t('assets.copyPlan') }}</button><button class="primary-action" @click="copy(installCommand)">{{ t('assets.copyInstall') }}</button></div>
        <p class="asset-feedback" role="status">{{ message || t('assets.cliHelp') }}</p>
        <div class="lifecycle-tools">
          <h3>{{ t('assets.maintain') }} <small>{{ t('assets.cliOps') }}</small></h3>
          <p>{{ t('assets.maintainHelp') }}</p>
          <div class="asset-actions"><button @click="copy(upgradePreviewCommand)">{{ t('assets.copyUpgrade') }}</button><button @click="copy(uninstallPreviewCommand)">{{ t('assets.copyRemove') }}</button></div>
          <p>{{ t('assets.cliRefuse') }}</p>
        </div>
      </section>
      <div v-else class="asset-detail asset-empty">{{ t('assets.pick') }}</div>
    </div>
  </div>
</template>
