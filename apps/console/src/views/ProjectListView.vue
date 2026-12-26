<script setup lang="ts">
import TemplateIdentity from '../components/TemplateIdentity.vue';
import MetricCard from '../components/MetricCard.vue';
import SlidingTabs from '../components/SlidingTabs.vue';
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import type { ProjectRecord } from '@forgekit/contracts';
import { listProjects } from '../api/projects';
import { useI18n } from '../i18n/useI18n';

const { t, locale } = useI18n();
const projects = ref<ProjectRecord[]>([]);
const loading = ref(true);
const error = ref('');
const filter = ref('all');
const activeMetric = ref('total');

const tabs = computed(() => [
  { id: 'all', label: t('projects.filterAll') },
  { id: 'web', label: t('projects.filterWeb') },
  { id: 'app', label: t('projects.filterApp') },
  { id: 'desktop', label: t('projects.filterDesktop') },
]);

const filtered = computed(() => projects.value.filter((project) => {
  if (filter.value === 'web') return ['vue-web', 'vue-admin', 'nuxt-site'].includes(project.template);
  if (filter.value === 'app') return ['uniapp'].includes(project.template);
  if (filter.value === 'desktop') return project.template === 'tauri-desktop';
  return true;
}));

const templateCount = computed(() => new Set(projects.value.map((project) => project.template)).size);
const featureCount = computed(() => projects.value.reduce((sum, project) => sum + project.features.length, 0));
const latest = computed(() => {
  const times = projects.value.map((project) => Date.parse(project.createdAt)).filter((value) => !Number.isNaN(value));
  return times.length ? Math.max(...times) : 0;
});

async function refresh(): Promise<void> {
  loading.value = true;
  error.value = '';
  try { projects.value = await listProjects(); }
  catch (reason) { error.value = reason instanceof Error ? reason.message : t('projects.loadFailed'); }
  finally { loading.value = false; }
}
onMounted(refresh);
</script>

<template>
  <div class="content" data-testid="projects-page">
    <div class="eyebrow">{{ t('projects.eyebrow') }}</div>
    <h1>{{ t('projects.title') }}<span>{{ t('projects.titleAccent') }}</span></h1>
    <p class="intro">{{ t('projects.intro') }}</p>
    <div class="metric-grid">
      <MetricCard :label="t('projects.kpiTotal')" :value="projects.length" :hint="t('projects.kpiHint')" :cue="t('projects.kpiDetail')" :active="activeMetric === 'total'" @select="activeMetric = 'total'" />
      <MetricCard :label="t('projects.kpiTemplates')" :value="templateCount" :hint="t('projects.kpiHint')" :cue="t('projects.kpiDetail')" :active="activeMetric === 'templates'" @select="activeMetric = 'templates'" />
      <MetricCard :label="t('projects.kpiFeatures')" :value="featureCount" :hint="t('projects.kpiHint')" :cue="t('projects.kpiDetail')" :active="activeMetric === 'features'" @select="activeMetric = 'features'" />
      <MetricCard :label="t('projects.kpiLatest')" :value="latest ? 1 : 0" :hint="latest ? new Date(latest).toLocaleDateString(locale) : '—'" :cue="t('projects.kpiDetail')" :active="activeMetric === 'latest'" @select="activeMetric = 'latest'" />
    </div>
    <div class="metric-drawer-shell" :class="{ 'is-open': !!activeMetric && !loading }">
      <div class="metric-drawer-clip">
        <div class="metric-drawer-card">
          <div class="breakdown">
            <div class="bd-item"><div class="bd-name">{{ t('projects.filterWeb') }}</div><div class="bd-val">{{ projects.filter(p => ['vue-web','vue-admin','nuxt-site'].includes(p.template)).length }}</div></div>
            <div class="bd-item"><div class="bd-name">{{ t('projects.filterApp') }}</div><div class="bd-val">{{ projects.filter(p => p.template === 'uniapp').length }}</div></div>
            <div class="bd-item"><div class="bd-name">{{ t('projects.filterDesktop') }}</div><div class="bd-val">{{ projects.filter(p => p.template === 'tauri-desktop').length }}</div></div>
            <div class="bd-item"><div class="bd-name">{{ t('projects.kpiTemplates') }}</div><div class="bd-val">{{ templateCount }}</div></div>
          </div>
        </div>
      </div>
    </div>
    <div class="section-toolbar">
      <SlidingTabs v-model="filter" :tabs="tabs" :label="t('projects.records')" />
      <div><RouterLink class="primary-link" to="/projects/new/beginner">{{ t('projects.beginner') }}</RouterLink><button type="button" class="subtle-button" :disabled="loading" @click="refresh">{{ t('projects.refresh') }}</button><RouterLink class="primary-link" to="/projects/new">{{ t('projects.create') }}</RouterLink></div>
    </div>
    <section v-if="loading" class="state-card" role="status">{{ t('projects.loading') }}</section>
    <section v-else-if="error" class="state-card" role="alert"><strong>{{ t('projects.errorTitle') }}</strong><p>{{ error }}</p><button class="subtle-button" @click="refresh">{{ t('projects.retry') }}</button></section>
    <section v-else-if="!projects.length" class="state-card"><strong>{{ t('projects.emptyTitle') }}</strong><p>{{ t('projects.emptyBody') }}</p><RouterLink class="primary-link" to="/projects/new">{{ t('projects.emptyCta') }}</RouterLink></section>
    <div v-else class="project-grid" data-testid="project-grid">
      <RouterLink v-for="project in filtered" :key="project.id" class="project-card" :to="`/projects/${encodeURIComponent(project.slug)}`">
        <div class="project-card-top"><TemplateIdentity :template="project.template" short /></div>
        <strong>{{ project.name }}</strong>
        <p>{{ project.features.length ? project.features.join(' · ') : t('projects.noFeatures') }}</p>
        <small>{{ t('projects.createdAt', { time: new Date(project.createdAt).toLocaleString(locale) }) }}</small>
      </RouterLink>
    </div>
  </div>
</template>
