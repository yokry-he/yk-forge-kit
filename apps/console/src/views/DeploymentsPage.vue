<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, useId, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { ElButton, ElInput, ElInputNumber, ElForm, ElFormItem, ElAlert } from 'element-plus';
import 'element-plus/theme-chalk/el-button.css';
import 'element-plus/theme-chalk/el-input.css';
import 'element-plus/theme-chalk/el-input-number.css';
import 'element-plus/theme-chalk/el-form.css';
import 'element-plus/theme-chalk/el-form-item.css';
import 'element-plus/theme-chalk/el-alert.css';
import 'element-plus/theme-chalk/el-tag.css';
import 'element-plus/theme-chalk/el-popconfirm.css';
import type { Deployment, DeployTarget, DeployMode, DeployMirrors, DeployTimeouts, HostSetupPlanResponse } from '@forgekit/contracts';
import { DeployConfigSchema, DeployTargetCreateSchema, DeployTargetUpdateSchema, ProxyListenFieldSchema, deployIsActive } from '@forgekit/contracts';
import { useBuildProjectAccess } from '../composables/useBuildProjectAccess';
import { listDeployTargets, saveDeployTarget, removeDeployTarget, listDeployments, getDeployment, rollbackDeployment } from '../api/deploys';
import { ProjectApiError } from '../api/projects';
import { clearSession } from '../auth/session';
import DeployLogViewer from '../components/deploys/DeployLogViewer.vue';
import CloudHostsPanel from '../components/cloud/CloudHostsPanel.vue';
import DeployModeFields from '../components/deploys/DeployModeFields.vue';
import DeployBuildFields from '../components/deploys/DeployBuildFields.vue';
import DeployTargetRow from '../components/deploys/DeployTargetRow.vue';
import StackDetectionPanel from '../components/deploys/StackDetectionPanel.vue';
import DeploymentTable from '../components/deploys/DeploymentTable.vue';
import { useI18n } from '../i18n/useI18n';
const { t } = useI18n();
const route = useRoute(), router = useRouter();
const slug = computed(() => String(route.params.slug ?? ''));
const { project, accessVerified, error: accessError, loading, canRun } = useBuildProjectAccess(slug);
const targets = ref<DeployTarget[]>([]), jobs = ref<Deployment[]>([]), selected = ref<Deployment | null>(null);
const error = ref(''), busy = ref(false), editing = ref<string | null>(null), formVisible = ref(false);
const loaded = ref(false);
// 权限定时复核会短暂卸载目标行，仅在本页保留待审计划及任务 ID，不保留确认状态或日志。
const setupPlans = ref<Record<string, HostSetupPlanResponse | undefined>>({});
const setupJobs = ref<Record<string, string>>({});
const defaults = () => ({ timeouts: {} as Partial<DeployTimeouts>, mirrors: { preset: 'disabled' } as DeployMirrors,
  mode: 'static' as DeployMode, config: DeployConfigSchema.parse({}), name: '', host: '', port: 22, username: 'deploy', hostKey: '', basePath: '/srv/forgekit', retention: 5, proxyListen: '', privateKey: '' });
const form = reactive(defaults());
const listenHintId = useId(), listenTouched = ref(false);
const invalidListen = computed(() => listenTouched.value && !ProxyListenFieldSchema.safeParse(form.proxyListen).success);
let disposed = false, requestVersion = 0;
let generation = 0, refreshTimer: ReturnType<typeof setTimeout> | undefined;
function clearForm() { Object.assign(form, defaults()); listenTouched.value = false; editing.value = null; formVisible.value = false; }
function clearData() { setupPlans.value = {}; setupJobs.value = {}; loaded.value = false; targets.value = []; jobs.value = []; selected.value = null; clearForm(); }
async function failure(reason: unknown) {
  error.value = reason instanceof ProjectApiError ? reason.message : t('deploy.error');
  if (reason instanceof ProjectApiError && [401, 403, 404].includes(reason.status)) {
    ++generation; clearData(); project.value = null;
    if (reason.status === 401) { await clearSession(); await router.replace({ path: '/auth/login', query: { returnTo: route.fullPath } }); }
  }
}
async function refresh() {
  const pid = project.value?.id, gen = generation, request = ++requestVersion;
  if (!pid || !accessVerified.value) return;
  try {
    const [nextTargets, nextJobs] = await Promise.all([listDeployTargets(pid), listDeployments(pid)]);
    if (gen !== generation || request !== requestVersion) return;
    loaded.value = true; targets.value = nextTargets; jobs.value = nextJobs;
    const id = String(route.params.deploymentId ?? '');
    const next = nextJobs.find(job => job.id === id) ?? (id ? await getDeployment(pid, id) : null);
    if (gen === generation && request === requestVersion) selected.value = next;
  } catch (reason) { if (gen === generation && request === requestVersion) await failure(reason); }
}
function edit(target?: DeployTarget) {
  clearForm(); editing.value = target?.id ?? null;
  if (target) Object.assign(form, { name: target.name, host: target.host ?? '', port: target.port ?? 22, username: target.username ?? '',
    hostKey: target.hostKey ?? '', basePath: target.basePath ?? '', retention: target.retention, proxyListen: target.proxyListen ?? '',
    timeouts: { ...target.timeouts }, mirrors: target.mirrors ?? { preset: 'disabled' },
    mode: target.mode ?? 'static', config: DeployConfigSchema.parse(target.config ?? {}) });
  formVisible.value = true;
}
const immutableConnection = computed(() => !!editing.value && (!!targets.value.find(target => target.id === editing.value)?.currentReleaseId ||
  jobs.value.some(job => job.deployTargetId === editing.value)));
async function save() {
  if (!project.value || !canRun.value || busy.value) return;
  error.value = '';
  listenTouched.value = true;
  if (invalidListen.value) return;
  // 模式切换保留本地草稿，只提交当前模式可见的选项。
  const { imageRef, composeFile, service, frontendService, frontendPort, ...shared } = form.config;
  const config = form.mode === 'static' ? null : form.mode === 'container' ? { ...shared, imageRef }
    : { ...shared, composeFile, service, frontendService, ...(frontendService ? { frontendPort } : {}) };
  const input = { ...form, config,
    timeouts: config && Object.keys(form.timeouts).length ? form.timeouts : null,
    mirrors: config ? form.mirrors : null, ...(editing.value && !form.privateKey ? { privateKey: undefined } : {}) };
  const parsed = (editing.value ? DeployTargetUpdateSchema : DeployTargetCreateSchema).safeParse(input);
  if (!parsed.success) {
    const fields = parsed.error.issues.map(issue => issue.path[0]);
    error.value = t(fields.includes('timeouts') ? 'deploy.timeout.invalid' : fields.includes('mirrors') ? 'deploy.mirror.invalid'
      : fields.includes('config') ? 'deploy.invalidConfig' : 'deploy.invalid');
    return;
  }
  const gen = generation; busy.value = true;
  try {
    await saveDeployTarget(project.value.id, editing.value ?? undefined, parsed.data);
    if (gen === generation) { clearForm(); await refresh(); }
  } catch (reason) { if (gen === generation) await failure(reason); }
  finally { if (gen === generation) busy.value = false; }
}
async function remove(target: DeployTarget) {
  if (!project.value || !canRun.value || busy.value) return;
  const gen = generation; busy.value = true; error.value = '';
  try { await removeDeployTarget(project.value.id, target.id); if (gen === generation) await refresh(); }
  catch (reason) { if (gen === generation) await failure(reason); }
  finally { if (gen === generation) busy.value = false; }
}
async function rollback(job: Deployment) {
  if (!project.value || !canRun.value || busy.value) return;
  const gen = generation; busy.value = true; error.value = '';
  try {
    const next = await rollbackDeployment(project.value.id, job.id);
    if (gen === generation) await router.push({ name: 'project-deployments', params: { slug: slug.value, deploymentId: next.id } });
  } catch (reason) { if (gen === generation) await failure(reason); }
  finally { if (gen === generation) busy.value = false; }
}
const activeTarget = (id: string) => !!setupJobs.value[id] || jobs.value.some(job => job.deployTargetId === id && deployIsActive(job.status));
function status(next: Deployment) { selected.value = next; const index = jobs.value.findIndex(job => job.id === next.id); if (index >= 0) jobs.value[index] = next; }
function schedule() { if (disposed) return; refreshTimer = setTimeout(async () => { await refresh(); schedule(); }, 10000); }
watch(() => project.value?.id, () => { ++generation; clearData(); busy.value = false; if (project.value) error.value = ''; void refresh(); }, { immediate: true });
watch(accessVerified, verified => { if (verified) void refresh(); });
watch(canRun, allowed => { if (!allowed) clearForm(); });
watch(() => route.params.deploymentId, () => { selected.value = null; void refresh(); });
schedule();
onBeforeUnmount(() => { disposed = true; ++generation; clearTimeout(refreshTimer); clearForm(); });
</script>
<template>
  <main class="content deploy-page">
    <header class="panel">
      <RouterLink class="inline-link" :to="{ name: 'project-detail', params: { slug } }">← {{ t('deploy.back') }}</RouterLink>
      <h1>{{ t('deploy.title') }}</h1>
      <RouterLink v-if="project && accessVerified" class="inline-link" :to="{ name: 'project-domains', params: { slug } }">{{ t('deploy.domains') }}</RouterLink>
      <p v-if="loading" role="status">{{ t('deploy.loading') }}</p>
      <ElAlert v-if="accessError || error" :title="accessError || error" type="error" :closable="false" role="alert" />
    </header>
    <template v-if="project && accessVerified">
      <section class="panel" :aria-label="t('deploy.targets')">
        <h2>{{ t('deploy.targets') }}</h2>
        <p>{{ t('deploy.targetsHint') }}</p>
        <div class="deploy-toolbar target-toolbar">
          <ElButton v-if="canRun" type="primary" class="deploy-button" :disabled="busy" @click="edit()">{{ t('deploy.add') }}</ElButton>
          <ElButton class="deploy-button" :disabled="busy" @click="refresh">{{ t('projects.refresh') }}</ElButton>
        </div>
        <ElForm v-if="formVisible && canRun" class="deploy-form" label-position="top" @submit.prevent="save">
          <ElFormItem :label="t('deploy.name')"><ElInput v-model="form.name" :aria-label="t('deploy.name')" :disabled="busy" /></ElFormItem>
          <DeployModeFields v-model:mode="form.mode" v-model:config="form.config" :immutable="immutableConnection" :disabled="busy" />
          <DeployBuildFields v-if="form.mode !== 'static'" v-model:timeouts="form.timeouts" v-model:mirrors="form.mirrors"
            :project-id="project.id" :disabled="busy" @failure="failure" />
          <ElFormItem :label="t('deploy.host')"><ElInput v-model="form.host" :aria-label="t('deploy.host')" :disabled="busy || immutableConnection" /></ElFormItem>
          <ElFormItem :label="t('cloud.port')"><ElInputNumber v-model="form.port" :aria-label="t('cloud.port')" :min="1" :max="65535" :disabled="busy || immutableConnection" /></ElFormItem>
          <ElFormItem :label="t('cloud.username')"><ElInput v-model="form.username" :aria-label="t('cloud.username')" :disabled="busy || immutableConnection" /></ElFormItem>
          <ElFormItem :label="t('deploy.pin')"><ElInput v-model="form.hostKey" :aria-label="t('cloud.hostKey')" type="textarea" :disabled="busy" /></ElFormItem>
          <ElFormItem :label="t('cloud.basePath')"><ElInput v-model="form.basePath" :aria-label="t('cloud.basePath')" :disabled="busy || immutableConnection" /></ElFormItem>
          <p v-if="immutableConnection" class="deploy-note">{{ t('deploy.immutable') }}</p>
          <ElFormItem :label="t('deploy.proxyListen')">
            <ElInput v-model="form.proxyListen" :aria-label="t('deploy.proxyListen')" :aria-describedby="listenHintId"
              :aria-invalid="invalidListen" :disabled="busy" placeholder="127.0.0.1:18090" @blur="listenTouched = true" />
            <span v-if="invalidListen" :id="listenHintId" class="deploy-error" role="alert">{{ t('deploy.invalidProxyListen') }}</span>
            <span v-else :id="listenHintId" class="deploy-note">{{ t('deploy.proxyListenHint') }}</span>
          </ElFormItem>
          <ElFormItem :label="t('cloud.retention')"><ElInputNumber v-model="form.retention" :aria-label="t('cloud.retention')" :min="1" :max="50" :disabled="busy" /></ElFormItem>
          <ElFormItem :label="t(editing ? 'deploy.keepKey' : 'cloud.privateKey')">
            <ElInput v-model="form.privateKey" :aria-label="t('deploy.key')" type="textarea" :rows="4" autocomplete="off" :disabled="busy" />
          </ElFormItem>
          <div class="deploy-toolbar">
            <ElButton class="deploy-button" native-type="submit" type="primary" :loading="busy">{{ t('deploy.save') }}</ElButton>
            <ElButton class="deploy-button" :disabled="busy" @click="clearForm">{{ t('cloud.cancel') }}</ElButton>
          </div>
        </ElForm>
        <p v-if="!loaded && !error" role="status">{{ t('deploy.loadingTargets') }}</p>
        <p v-else-if="loaded && !targets.length">{{ t('deploy.empty') }}</p>
        <DeployTargetRow v-for="target in targets" :key="target.id + target.updatedAt" :target="target" :project-id="project.id"
          v-model:setup-plan="setupPlans[target.id + target.updatedAt]"
          :setup-job-id="setupJobs[target.id] || ''" @update:setup-job-id="setupJobs[target.id] = $event"
          :slug="slug" :can-run="canRun" :busy="busy" :active-target="activeTarget" @edit="edit(target)" @remove="remove(target)"
          @rollback="rollback" @failure="failure" />
      </section>
      <StackDetectionPanel v-if="canRun" :key="'stack-' + project.id" :project-id="project.id" :targets="targets" :busy="busy || formVisible"
        :active-target="activeTarget" @applied="refresh" @failure="failure" />
      <section v-if="selected" class="panel" :aria-label="t('deploy.details')">
        <h2>{{ t('deploy.logs') }} · {{ t('deploy.status.' + selected.status) }}</h2><p>{{ selected.id }}</p>
        <DeployLogViewer :key="project.id + selected.id" :project-id="project.id" :deployment-id="selected.id"
          @status="status" @end="refresh" @unauthorized="failure(new ProjectApiError(t('deploy.accessExpired'), 401))"
          @forbidden="failure(new ProjectApiError(t('deploy.forbidden'), 403))" />
      </section>
      <section class="panel" :aria-label="t('deploy.history')">
        <h2>{{ t('deploy.history') }}</h2><p>{{ t('deploy.historyHint') }}</p>
        <p>{{ t('deploy.rollbackHint') }}</p>
        <RouterLink class="inline-link" :to="{ name: 'project-builds', params: { slug } }">{{ t('deploy.builds') }}</RouterLink>
        <p v-if="loaded && !jobs.length">{{ t('deploy.noJobs') }}</p>
        <DeploymentTable v-if="jobs.length" :slug="slug" :rows="jobs" :targets="targets" :can-run="canRun" :busy="busy"
          :active-target="activeTarget" @rollback="rollback" />
      </section>
      <CloudHostsPanel :project-id="project.id" :can-manage="canRun" :key="project.id"
        @imported="refresh" @unauthorized="failure(new ProjectApiError(t('deploy.accessExpired'), 401))"
        @forbidden="failure(new ProjectApiError(t('deploy.forbidden'), 403))" />
    </template>
  </main>
</template>

<style scoped>
.deploy-page { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gap); overflow-wrap: anywhere; }
.target-toolbar { margin-bottom: var(--gap); }
.deploy-form { max-width: 720px; margin-block: var(--gap); }
</style>
