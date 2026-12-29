<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ElButton, ElOption, ElSelect, ElTag } from 'element-plus';
import { DEPLOY_SOURCE_PREFIX, type Build, type DeployAnalysis, type DeployTarget } from '@forgekit/contracts';
import { listBuilds } from '../../api/builds';
import { analyzeDeploySource, applyDeployRecommendation } from '../../api/deploys';
import { ProjectApiError } from '../../api/projects';
import { useI18n } from '../../i18n/useI18n';

const props = defineProps<{
  projectId: string; targets: DeployTarget[]; busy: boolean; activeTarget: (id: string) => boolean;
}>();
const emit = defineEmits<{ applied: []; failure: [error: unknown] }>();
const { t } = useI18n();
const builds = ref<Build[]>([]);
const buildId = ref(''), targetId = ref(''), error = ref(''), applied = ref('');
const result = ref<DeployAnalysis>();
const pending = ref<'list' | 'analyze' | 'apply'>();
const target = computed(() => props.targets.find(item => item.id === targetId.value && !item.disabledAt));
const locked = computed(() => !!pending.value || props.busy || !target.value || props.activeTarget(targetId.value));
const sourceSnapshot = computed(() => builds.value.find(build => build.id === buildId.value)?.sourceRef.startsWith(DEPLOY_SOURCE_PREFIX));
let disposed = false;
onBeforeUnmount(() => { disposed = true; });

function reset() {
  result.value = undefined;
  targetId.value = ''; applied.value = ''; error.value = '';
}
watch(buildId, reset);
watch(targetId, () => { applied.value = ''; error.value = ''; });

async function request(action: 'list' | 'analyze' | 'apply') {
  if (pending.value || (action === 'apply' && (!result.value || locked.value))) return;
  pending.value = action; error.value = '';
  if (action !== 'apply') reset();
  try {
    if (action === 'list') {
      const items = await listBuilds(props.projectId, { limit: 100 });
      builds.value = items.filter(item => item.status === 'succeeded' && item.artifactKey && item.artifactSha256 && (!item.target || item.target === 'h5'));
      if (!builds.value.some(item => item.id === buildId.value)) buildId.value = builds.value[0]?.id ?? '';
    } else if (action === 'analyze') {
      result.value = await analyzeDeploySource(props.projectId, buildId.value);
    } else {
      const saved = await applyDeployRecommendation(props.projectId, targetId.value, buildId.value);
      if (!disposed) { applied.value = saved.name; emit('applied'); }
    }
  } catch (reason) {
    if (disposed) return;
    if (reason instanceof ProjectApiError && [401, 403].includes(reason.status)) emit('failure', reason);
    else error.value = reason instanceof ProjectApiError && reason.status === 429 ? 'deploy.rateLimit' : 'stack.error.' + action;
  } finally { pending.value = undefined; }
}
void request('list');
</script>

<template>
  <section class="panel" :aria-label="t('stack.title')">
    <h2>{{ t('stack.title') }}</h2>
    <p>{{ t('stack.hint') }}</p>
    <div class="deploy-toolbar deploy-controls">
      <label v-if="builds.length" class="deploy-choice">{{ t('stack.build') }}
        <ElSelect v-model="buildId" :aria-label="t('stack.build')" :disabled="!!pending" filterable>
          <ElOption v-for="item in builds" :key="item.id" :value="item.id" :label="'#' + item.number + ' · ' + item.sourceRef" />
        </ElSelect>
      </label>
      <ElButton v-if="buildId" class="deploy-button" type="primary" :disabled="!!pending" :loading="pending === 'analyze'" @click="request('analyze')">
        {{ t('stack.title') }}
      </ElButton>
      <ElButton class="deploy-button" :disabled="!!pending" :loading="pending === 'list'" @click="request('list')">{{ t('stack.refresh') }}</ElButton>
    </div>
    <div v-if="pending" class="deploy-note stack-feedback" role="status">{{ t('stack.loading.' + pending) }}</div>
    <div v-else-if="!builds.length && !error" class="deploy-note stack-feedback">{{ t('stack.empty') }}</div>
    <div v-if="result" class="stack-result">
      <div class="deploy-toolbar">
        <strong>{{ result.detection.frameworks.join(' · ') || t('stack.unknown') }}</strong>
        <ElTag type="info">{{ t('stack.confidence', { n: Math.round(result.detection.confidence * 100) }) }}</ElTag>
      </div>
      <dl class="stack-settings">
        <div><dt class="deploy-note">{{ t('stack.mode') }}</dt><dd class="stack-value">{{ t('deploy.mode.' + result.preview.mode) }}</dd></div>
        <template v-if="result.preview.mode !== 'static'">
          <div><dt class="deploy-note">{{ t('deploy.containerPort') }}</dt><dd class="stack-value">{{ result.preview.config.containerPort }}</dd></div>
          <div><dt class="deploy-note">{{ t('deploy.healthPath') }}</dt><dd class="stack-value">{{ result.preview.config.healthPath }}</dd></div>
        </template>
        <template v-if="result.preview.mode === 'compose'">
          <div><dt class="deploy-note">{{ t('deploy.service') }}</dt><dd class="stack-value">{{ result.preview.config.service }}</dd></div>
          <div v-if="result.preview.config.frontendService"><dt class="deploy-note">{{ t('stack.frontend') }}</dt>
            <dd class="stack-value">{{ result.preview.config.frontendService }} · {{ result.preview.config.frontendPort }}</dd>
          </div>
        </template>
      </dl>
      <div v-for="service in result.detection.services" :key="service.path" class="deploy-toolbar deploy-note">
        <strong>{{ service.path || t('stack.root') }}</strong>
        <span v-if="service.packageManager !== 'none'">{{ service.packageManager }}</span>
        <code v-if="service.buildCommand">{{ service.buildCommand }}</code>
        <span v-if="service.outputDir">{{ t('stack.output', { dir: service.outputDir }) }}</span>
      </div>
      <div class="deploy-note">{{ t('stack.reasons') }} · {{ result.detection.reasons.map(code => t('stack.reason.' + code)).join(' · ') }}</div>
      <div v-if="result.preview.mode === 'static' && sourceSnapshot" class="deploy-note">{{ t('stack.staticSource') }}</div>
      <div v-if="result.preview.files.length">
        <strong>{{ t('stack.files') }}</strong>
        <template v-for="file in result.preview.files" :key="file.path">
          <div v-if="file.existing" class="deploy-note">{{ file.path }} · {{ t('stack.existing') }}</div>
          <details v-else class="stack-file">
            <summary class="stack-filename">{{ file.path }}</summary>
            <pre class="deploy-preview" tabindex="0">{{ file.content }}</pre>
          </details>
        </template>
      </div>
      <template v-if="targets.length">
        <div class="deploy-toolbar deploy-controls">
          <label class="deploy-choice">{{ t('deploy.targets') }}
            <ElSelect v-model="targetId" :aria-label="t('deploy.select')" :placeholder="t('deploy.select')" :disabled="!!pending">
              <ElOption v-for="item in targets" :key="item.id" :value="item.id" :disabled="!!item.disabledAt"
                :label="item.name + ' · ' + t('deploy.mode.' + (item.mode ?? 'static'))" />
            </ElSelect>
          </label>
          <ElButton class="deploy-button" type="primary" :disabled="locked || !!applied" :loading="pending === 'apply'" @click="request('apply')">
            {{ t('stack.apply') }}
          </ElButton>
        </div>
        <div v-if="applied" role="status" class="stack-done">{{ t('stack.applied', { name: applied }) }}</div>
        <div v-else class="deploy-note">{{ t('stack.applyHint') }}</div>
      </template>
      <div v-else class="deploy-note">{{ t('deploy.needTarget') }}</div>
    </div>
    <div v-if="error" role="alert" class="deploy-error stack-feedback">{{ t(error) }}</div>
  </section>
</template>

<style scoped>
.stack-feedback { margin-top: .75rem; }
.stack-result {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: .875rem; font-size: .875rem;
  border-top: 1px solid var(--border-subtle); margin-top: var(--gap); padding-top: var(--gap);
}
.stack-settings { margin: 0; display: flex; flex-wrap: wrap; gap: .625rem 2rem; }
.stack-value { margin: .125rem 0 0; font-variant-numeric: tabular-nums; }
.stack-result .stack-file { margin-top: .5rem; }
.stack-filename { cursor: pointer; padding-block: .25rem; color: var(--primary); font: .8125rem var(--font-mono); }
.stack-done { color: var(--ok-ink); }
</style>
