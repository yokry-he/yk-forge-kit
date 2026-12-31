<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { ElButton, ElFormItem, ElInput, ElInputNumber, ElOption, ElSelect } from 'element-plus';
import {
  CHINA_DEPLOY_MIRRORS, DEPLOY_TIMEOUT_LIMITS, DeployMirrorsSchema,
  type DeployMirrors, type DeployTimeouts,
} from '@forgekit/contracts';
import { getDeployTimeoutDefaults } from '../../api/deploys';
import { ProjectApiError } from '../../api/projects';
import { useI18n } from '../../i18n/useI18n';

const props = defineProps<{ projectId: string; disabled: boolean }>();
const emit = defineEmits<{ failure: [reason: unknown] }>();
const timeouts = defineModel<Partial<DeployTimeouts>>('timeouts', { required: true });
const mirrors = defineModel<DeployMirrors>('mirrors', { required: true });
const { t } = useI18n();
const hint = useId();
const phases = Object.keys(DEPLOY_TIMEOUT_LIMITS) as (keyof DeployTimeouts)[];
const sources = Object.keys(CHINA_DEPLOY_MIRRORS) as (keyof typeof CHINA_DEPLOY_MIRRORS)[];
const defaults = ref<DeployTimeouts>();
const failed = ref(false), retry = ref(0);

watch([() => props.projectId, retry], async ([id], _, onCleanup) => {
  let stale = false;
  onCleanup(() => { stale = true; });
  failed.value = false;
  defaults.value = undefined;
  try {
    const result = await getDeployTimeoutDefaults(id);
    if (!stale) defaults.value = result;
  } catch (reason) {
    if (stale) return;
    if (reason instanceof ProjectApiError && [401, 403].includes(reason.status)) emit('failure', reason);
    else failed.value = true;
  }
}, { immediate: true });

function invalid(phase: keyof DeployTimeouts) {
  const value = timeouts.value[phase];
  const [min, max] = DEPLOY_TIMEOUT_LIMITS[phase];
  return value !== undefined && (!Number.isInteger(value) || value < min || value > max);
}
function updateTimeout(phase: keyof DeployTimeouts, seconds: number | undefined | null) {
  const next = { ...timeouts.value };
  if (seconds == null) delete next[phase];
  else next[phase] = seconds;
  timeouts.value = next;
}
function changePreset(preset: DeployMirrors['preset']) {
  mirrors.value = preset === 'custom' ? { preset, urls: {} } : { preset };
}
function updateUrl(key: typeof sources[number], url: string) {
  if (mirrors.value.preset !== 'custom') return;
  const urls = { ...mirrors.value.urls };
  if (url.trim()) urls[key] = url.trim();
  else delete urls[key];
  mirrors.value = { preset: 'custom', urls };
}
const mirrorErrors = computed(() => DeployMirrorsSchema.safeParse(mirrors.value).error?.issues ?? []);
</script>

<template>
  <section class="deploy-build" :aria-label="t('deploy.timeout.title')">
    <strong>{{ t('deploy.timeout.title') }}</strong>
    <p class="deploy-note deploy-build-hint">{{ t('deploy.timeout.hint') }}</p>
    <div v-if="failed" class="deploy-toolbar" role="alert">
      <span class="deploy-error">{{ t('deploy.timeout.failed') }}</span>
      <ElButton :disabled="disabled" @click="retry++">{{ t('projects.refresh') }}</ElButton>
    </div>
    <p v-else-if="!defaults" class="deploy-note" role="status">{{ t('deploy.timeout.loading') }}</p>
    <div class="deploy-build-grid">
      <ElFormItem v-for="phase in phases" :key="phase" :label="t('deploy.timeout.' + phase)">
        <ElInputNumber :model-value="timeouts[phase]" :placeholder="String(defaults?.[phase] ?? '')" :controls="false"
          :aria-label="t('deploy.timeout.' + phase)" :aria-invalid="invalid(phase)" :aria-describedby="hint + phase"
          :disabled="disabled" @update:model-value="updateTimeout(phase, $event)" />
        <span :id="hint + phase" class="deploy-build-range" :class="invalid(phase) ? 'deploy-error' : 'deploy-note'">
          <template v-if="defaults && timeouts[phase] === undefined">{{ t('deploy.timeout.inherit', { seconds: defaults[phase] }) }} · </template>
          {{ t('deploy.timeout.range', { min: DEPLOY_TIMEOUT_LIMITS[phase][0], max: DEPLOY_TIMEOUT_LIMITS[phase][1] }) }}
        </span>
      </ElFormItem>
    </div>
    <ElFormItem :label="t('deploy.mirror.title')">
      <ElSelect :model-value="mirrors.preset" :aria-label="t('deploy.mirror.title')" :disabled="disabled" @change="changePreset">
        <ElOption v-for="preset in ['disabled', 'china', 'custom']" :key="preset" :value="preset" :label="t('deploy.mirror.' + preset)" />
      </ElSelect>
      <span class="deploy-note">{{ t('deploy.mirror.hint') }}</span>
    </ElFormItem>
    <dl v-if="mirrors.preset === 'china'" class="deploy-mirror-summary">
      <template v-for="source in sources" :key="source">
        <dt>{{ t('deploy.mirror.' + source) }}</dt>
        <dd class="deploy-mirror-url">{{ CHINA_DEPLOY_MIRRORS[source] }}</dd>
      </template>
    </dl>
    <template v-if="mirrors.preset === 'custom'">
      <p class="deploy-note deploy-build-hint">{{ t('deploy.mirror.customHint') }}</p>
      <div class="deploy-build-grid deploy-mirror-grid">
        <ElFormItem v-for="source in sources" :key="source" :label="t('deploy.mirror.' + source)">
          <ElInput :model-value="mirrors.urls[source]" :aria-label="t('deploy.mirror.' + source)" :disabled="disabled"
            autocomplete="off" :placeholder="CHINA_DEPLOY_MIRRORS[source]"
            :aria-invalid="mirrorErrors.some(issue => issue.path.includes(source))" @update:model-value="updateUrl(source, $event)" />
        </ElFormItem>
      </div>
      <p v-if="mirrorErrors.length" class="deploy-error" role="alert">{{ t('deploy.mirror.invalid') }}</p>
    </template>
  </section>
</template>

<style scoped>
.deploy-build {
  margin-bottom: var(--gap);
  padding: var(--gap) var(--gap) 0;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius);
  display: flow-root;
}
.deploy-build-hint { margin: .375rem 0 var(--gap); }
.deploy-build-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr)); column-gap: var(--gap); }
.deploy-build-range { width: 100%; margin-top: .25rem; font-variant-numeric: tabular-nums; }
.deploy-mirror-grid { grid-template-columns: repeat(auto-fit, minmax(min(17rem, 100%), 1fr)); }
.deploy-mirror-summary { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: .5rem; font-size: .8125rem; }
.deploy-mirror-url { margin: 0; color: var(--ink-secondary); overflow-wrap: anywhere; }
</style>
