<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { ElButton, ElPopconfirm, ElTag } from 'element-plus';
import { RuntimeLogInputSchema, type Deployment, type DeployTarget, type DeployPreflight, type HostSetupPlanResponse } from '@forgekit/contracts';
import { listDeployReleases, preflightDeployTarget } from '../../api/deploys';
import { createRuntimeSession, cancelRuntimeSession } from '../../api/runtime-logs';
import { ProjectApiError } from '../../api/projects';
import { useI18n } from '../../i18n/useI18n';
import RuntimeLogViewer from '../runtime/RuntimeLogViewer.vue';
import HostSetupPanel from './HostSetupPanel.vue';
import DeploymentTable from './DeploymentTable.vue';

const props = defineProps<{
  target: DeployTarget; projectId: string; slug: string; canRun: boolean;
  busy: boolean; activeTarget: (id: string) => boolean;
}>();
const emit = defineEmits<{ edit: []; remove: []; rollback: [job: Deployment]; failure: [error: unknown] }>();
const { t } = useI18n();
const setupJobId = defineModel<string>('setupJobId', { required: true });
const setupPlan = defineModel<HostSetupPlanResponse>('setupPlan');
const setupVisible = ref(!!setupJobId.value || !!setupPlan.value), submitting = ref(false);
const mode = computed(() => props.target.mode ?? 'static');
const details = ref(false), releases = ref<Deployment[] | null>(null), sessionId = ref('');
const check = ref<DeployPreflight | null>(null);
const pending = ref<'preflight' | 'releases' | 'logs' | null>(null);
const disabled = computed(() => props.busy || submitting.value || !!setupJobId.value || props.activeTarget(props.target.id) || !!pending.value);
const error = ref('');
let disposed = false;
onBeforeUnmount(() => { disposed = true; });

function denied(status: number) {
  emit('failure', new ProjectApiError(t(status === 401 ? 'deploy.accessExpired' : 'deploy.forbidden'), status));
}

async function request(action: 'preflight' | 'releases' | 'logs') {
  if (pending.value || (action === 'preflight' && (!props.canRun || disabled.value))) return;
  pending.value = action; error.value = '';
  const pid = props.projectId, id = props.target.id;
  try {
    if (action === 'preflight') {
      check.value = null;
      const result = await preflightDeployTarget(pid, id);
      if (!disposed) check.value = result;
    } else if (action === 'releases') {
      releases.value = null;
      const result = await listDeployReleases(pid, id);
      if (!disposed) releases.value = result;
    } else {
      sessionId.value = '';
      const session = await createRuntimeSession(pid, RuntimeLogInputSchema.parse({ source: 'container', deployTargetId: id, lines: 200 }));
      // 卸载后失去接管新会话的查看器，主动释放主机配额。
      if (disposed) await cancelRuntimeSession(pid, session.id);
      else sessionId.value = session.id;
    }
  } catch (reason) {
    if (disposed) return;
    if (reason instanceof ProjectApiError && [401, 403, 404].includes(reason.status)) emit('failure', reason);
    else if (action === 'preflight' && reason instanceof ProjectApiError && reason.status === 503) error.value = t('deploy.error.preflight_unavailable');
    else error.value = reason instanceof ProjectApiError ? reason.message : t('deploy.error');
  } finally { pending.value = null; }
}

function toggleSetup() {
  setupVisible.value = !setupVisible.value;
  if (!setupVisible.value) setupPlan.value = undefined;
}

function toggle() {
  details.value = !details.value;
  if (details.value) void request('releases');
  else sessionId.value = '';
}
</script>

<template>
  <article class="deploy-target">
    <div class="deploy-toolbar">
      <strong>{{ target.name }}</strong>
      <ElTag type="info">{{ t('deploy.mode.' + mode) }}</ElTag>
      <small class="deploy-note">{{ target.username }}@{{ target.host }}:{{ target.port }} · {{ t('deploy.retention', { n: target.retention }) }}</small>
      <small v-if="target.proxyListen" class="deploy-note">{{ t('deploy.listen') }} · <code>{{ target.proxyListen }}</code></small>
    </div>
    <small class="deploy-note">{{ t('deploy.current') }} · {{ target.currentReleaseId || t('deploy.unpublished') }}</small>
    <div class="deploy-toolbar">
      <ElButton v-if="canRun" class="deploy-button" :disabled="disabled" @click="emit('edit')">{{ t('deploy.edit') }}</ElButton>
      <ElButton v-if="canRun" class="deploy-button" :disabled="disabled" :loading="pending === 'preflight'" @click="request('preflight')">{{ t('deploy.preflight') }}</ElButton>
      <ElButton v-if="canRun" class="deploy-button" :aria-expanded="setupVisible" :aria-controls="'setup-' + target.id"
        :disabled="disabled" @click="toggleSetup">{{ t('setup.title') }}</ElButton>
      <ElButton class="deploy-button" :disabled="!!pending || !!setupJobId" :aria-controls="'releases-' + target.id" :aria-expanded="details" @click="toggle">
        {{ t(mode === 'static' ? 'deploy.releases' : 'deploy.releasesLogs') }} ···
      </ElButton>
    </div>
    <div v-if="pending" role="status" class="deploy-note">{{ t(pending === 'preflight' ? 'deploy.preflightLoading' : pending === 'logs' ? 'deploy.logLoading' : 'deploy.releaseLoading') }}</div>
    <div v-if="error" role="alert" class="deploy-error">{{ error }}</div>
    <div v-if="!setupJobId && check?.ok" role="status" class="preflight-ok">{{ t('deploy.preflightOK') }}</div>
    <ul v-else-if="!setupJobId && check" role="alert" class="deploy-error">
      <li v-for="code in check.errors" :key="code">{{ t('deploy.error.' + code) }}</li>
    </ul>
    <HostSetupPanel v-if="canRun && setupVisible" :id="'setup-' + target.id" v-model:job-id="setupJobId"
      v-model:plan="setupPlan" v-model:submitting="submitting" @starting="check = null"
      :target="target" :project-id="projectId" :disabled="busy || !!pending || activeTarget(target.id)"
      @failure="emit('failure', $event)" @ready="request('preflight')" />
    <section v-if="details" :id="'releases-' + target.id" class="deploy-details" :aria-label="t('deploy.releases')">
      <div class="deploy-toolbar">
        <strong>{{ t('deploy.releases') }}</strong>
        <ElButton class="deploy-button" :disabled="!!pending" @click="request('releases')">{{ t('projects.refresh') }}</ElButton>
        <ElButton v-if="mode !== 'static'" class="deploy-button" :disabled="!!pending || !target.currentReleaseId" @click="request('logs')">{{ t('deploy.startLogs') }}</ElButton>
        <ElPopconfirm v-if="canRun" :title="t('deploy.deleteConfirm')" :confirm-button-text="t('cloud.delete')" :cancel-button-text="t('cloud.cancel')" @confirm="emit('remove')">
          <template #reference><ElButton class="deploy-button" type="danger" plain :disabled="disabled">{{ t('cloud.delete') }}</ElButton></template>
        </ElPopconfirm>
      </div>
      <DeploymentTable v-if="releases?.length" releases :slug="slug" :rows="releases" :targets="[target]" :can-run="canRun" :active-target="activeTarget"
        :busy="busy || !!pending" @rollback="emit('rollback', $event)" />
      <p v-else-if="releases" class="deploy-note">{{ t('deploy.noReleases') }}</p>
      <RuntimeLogViewer v-if="sessionId" :key="sessionId" container :project-id="projectId" :session-id="sessionId" @denied="denied" />
    </section>
  </article>
</template>

<style scoped>
.deploy-target { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; padding-block: var(--gap); border-top: 1px solid var(--border-subtle); overflow-wrap: anywhere; }
.deploy-details { min-width: 0; border-left: 2px solid var(--border-strong); padding-left: .75rem; }
.preflight-ok { color: var(--ok-ink); font-size: .8125rem; }
</style>
