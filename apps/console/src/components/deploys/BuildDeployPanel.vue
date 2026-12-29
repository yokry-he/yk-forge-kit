<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { ElButton, ElSelect, ElOption } from 'element-plus';
import 'element-plus/theme-chalk/el-button.css';
import 'element-plus/theme-chalk/el-select.css';
import 'element-plus/theme-chalk/el-option.css';
import type { DeployTarget } from '@forgekit/contracts';
import { listDeployTargets, triggerDeployment } from '../../api/deploys';
import { ProjectApiError } from '../../api/projects';
import { useI18n } from '../../i18n/useI18n';
const { t } = useI18n();
const props = defineProps<{ projectId: string; slug: string; buildId: string; canManage: boolean; deploySource?: boolean }>();
const emit = defineEmits<{ unauthorized: []; forbidden: [] }>();
const router = useRouter();
const targets = ref<DeployTarget[]>([]), selected = ref(''), busy = ref(false), error = ref('');
const loading = ref(false);
const targetId = useId();
const hintId = `${targetId}-hint`;
let generation = 0;
watch(() => [props.projectId, props.buildId, props.deploySource], async () => {
  const gen = ++generation; targets.value = []; selected.value = ''; error.value = ''; busy.value = false; loading.value = true;
  try {
    const result = await listDeployTargets(props.projectId);
    if (gen === generation) targets.value = props.deploySource
      ? result.filter(target => target.mode === 'container' || target.mode === 'compose') : result;
  }
  catch (reason) { if (gen === generation) failure(reason); }
  finally { if (gen === generation) loading.value = false; }
}, { immediate: true });
onBeforeUnmount(() => { ++generation; });
function failure(reason: unknown) {
  error.value = reason instanceof ProjectApiError ? reason.message : t('deploy.error');
  if (reason instanceof ProjectApiError && reason.status === 401) emit('unauthorized');
  if (reason instanceof ProjectApiError && [403, 404].includes(reason.status)) emit('forbidden');
}
async function deploy() {
  if (!props.canManage || busy.value || !selected.value) return;
  const gen = generation; busy.value = true; error.value = '';
  try {
    const job = await triggerDeployment(props.projectId, props.buildId, selected.value);
    if (gen === generation) await router.push({ name: 'project-deployments', params: { slug: props.slug, deploymentId: job.id } });
  } catch (reason) { if (gen === generation) failure(reason); }
  finally { if (gen === generation) busy.value = false; }
}
</script>
<template>
  <section class="build-detail-card build-deploy-panel" :aria-label="t('deploy.title')">
    <header class="build-panel-header">
      <h2>{{ t('deploy.linux') }}</h2>
      <RouterLink class="inline-link" :to="{ name: 'project-deployments', params: { slug } }">{{ t('deploy.manage') }}</RouterLink>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="canManage">
      <div class="build-panel-controls">
        <div class="build-panel-field">
          <label :for="targetId">{{ t('deploy.targets') }}</label>
          <ElSelect :id="targetId" v-model="selected" class="deploy-target-select" :aria-label="t('deploy.targets')"
            :aria-describedby="!selected ? hintId : undefined" :placeholder="t('deploy.select')" :no-data-text="t('deploy.noTargets')" :disabled="busy || loading">
            <ElOption v-for="target in targets" :key="target.id" :label="target.name + ' · ' + t('deploy.mode.' + (target.mode ?? 'static'))" :value="target.id" />
          </ElSelect>
        </div>
        <ElButton class="subtle-button" :disabled="busy || loading || !targets.length || !selected" :loading="busy"
          :aria-describedby="!selected ? hintId : undefined" @click="deploy">{{ t('deploy.trigger') }}</ElButton>
      </div>
      <p v-if="loading" :id="hintId" role="status">{{ t('deploy.loadingTargets') }}</p>
      <p v-else-if="error && !targets.length" :id="hintId">{{ t('deploy.unavailable') }}</p>
      <div v-else-if="!targets.length" class="build-panel-empty">
        <p :id="hintId">{{ t('deploy.needTarget') }}</p>
        <RouterLink class="subtle-button" :to="{ name: 'project-deployments', params: { slug } }">{{ t('deploy.newTarget') }}</RouterLink>
      </div>
      <p v-else-if="!selected" :id="hintId">{{ t('deploy.firstSelect') }}</p>
    </template>
    <p v-else>{{ t('deploy.readOnly') }}</p>
  </section>
</template>
