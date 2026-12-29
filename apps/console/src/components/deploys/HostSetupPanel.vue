<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
import { ElButton, ElCheckbox, ElOption, ElSelect, ElTag } from 'element-plus';
import { deployIsActive, HostSetupMirrorSchema, type HostSetupJob, type HostSetupPlanResponse, type HostSetupMirror, type DeployTarget } from '@forgekit/contracts';
import { executeHostSetup, getHostSetupJob, listHostSetupLogs, planHostSetup } from '../../api/deploys';
import { ProjectApiError } from '../../api/projects';
import { useI18n } from '../../i18n/useI18n';

const props = defineProps<{ projectId: string; target: DeployTarget; disabled: boolean }>();
const emit = defineEmits<{ failure: [error: unknown]; starting: []; ready: [] }>();
const jobId = defineModel<string>('jobId', { required: true });
const { t, locale } = useI18n();
const plan = defineModel<HostSetupPlanResponse>('plan');
const submitting = defineModel<boolean>('submitting', { required: true });
const disclosureId = useId();
const expandedSteps = ref(new Set<string>());
const coexistence = computed(() => plan.value?.coexistence);
const portOwner = computed(() => {
  const key = 'setup.owner.' + coexistence.value?.port80Owner;
  const owner = t(key);
  return owner === key ? t('setup.owner.unknown') : owner;
});
const copyState = ref<'idle' | 'pending' | 'copied' | 'failed'>('idle');
watch(plan, () => { expandedSteps.value.clear(); copyState.value = 'idle'; });

async function copySnippet() {
  const current = plan.value;
  const snippet = current?.coexistence?.reverseProxySnippet;
  if (!snippet || copyState.value === 'pending') return;
  copyState.value = 'pending';
  try {
    await navigator.clipboard.writeText(snippet);
    if (current === plan.value) copyState.value = 'copied';
  } catch {
    if (current === plan.value) copyState.value = 'failed';
  }
}

function toggleStep(id: string) {
  if (expandedSteps.value.has(id)) expandedSteps.value.delete(id);
  else expandedSteps.value.add(id);
}

const mirror = ref<HostSetupMirror>(plan.value?.mirror ?? 'none');
const job = ref<HostSetupJob>(), logs = ref(''), error = ref(''), confirmed = ref(false);
const pending = ref<'plan' | 'execute' | 'poll'>();
const locked = computed(() => !!pending.value || !!jobId.value || props.disabled);
let timer: ReturnType<typeof setTimeout> | undefined;
let disposed = false, seq = 0;
onBeforeUnmount(() => { disposed = true; clearTimeout(timer); });

function reset() {
  confirmed.value = false; plan.value = undefined; error.value = '';
  job.value = undefined; logs.value = ''; seq = 0;
}
watch(mirror, reset);
function label(id: string, summary: string) {
  const key = 'setup.step.' + id;
  return locale.value === 'en' && t(key) !== key ? t(key) : summary;
}
function failure(reason: unknown, fallback: string) {
  if (disposed) return;
  if (reason instanceof ProjectApiError && [401, 403].includes(reason.status)) emit('failure', reason);
  else error.value = reason instanceof ProjectApiError && reason.status === 429 ? 'deploy.rateLimit' : fallback;
}
async function preview() {
  if (locked.value) return;
  reset(); pending.value = 'plan';
  try {
    plan.value = await planHostSetup(props.projectId, props.target.id, mirror.value);
  } catch (reason) { failure(reason, 'setup.planError'); }
  finally { pending.value = undefined; }
}
async function execute() {
  if (locked.value || !confirmed.value || !plan.value || plan.value.mirror !== mirror.value) return;
  pending.value = 'execute'; submitting.value = true; error.value = ''; emit('starting');
  try {
    const created = await executeHostSetup(props.projectId, props.target.id, mirror.value, plan.value.planToken);
    if (disposed) return;
    job.value = created; jobId.value = created.id;
  } catch (reason) { failure(reason, 'setup.startError'); }
  finally { submitting.value = false; plan.value = undefined; confirmed.value = false; pending.value = undefined; }
}
async function poll(id: string) {
  if (!id || disposed || pending.value) return;
  pending.value = 'poll'; error.value = '';
  try {
    const status = await getHostSetupJob(props.projectId, id);
    if (disposed) return;
    if (status.id !== id || status.deployTargetId !== props.target.id || status.projectId !== props.projectId) throw new Error('setup_target_mismatch');
    // 先读任务状态，再按序号补日志，避免终态前写入的末尾日志丢失。
    const events = await listHostSetupLogs(props.projectId, id, seq);
    if (disposed) return;
    job.value = status;
    for (const event of events) {
      if (event.jobId !== id || event.seq <= seq) continue;
      logs.value += event.content; seq = event.seq;
    }
    if (deployIsActive(status.status) || events.length === 500) {
      timer = setTimeout(() => void poll(id), 2000);
    } else {
      jobId.value = '';
      await nextTick();
      if (!disposed && status.status === 'succeeded') emit('ready');
    }
  } catch (reason) {
    if (disposed) return;
    if (reason instanceof ProjectApiError && reason.status === 404) {
      jobId.value = ''; job.value = undefined; logs.value = '';
    }
    failure(reason, 'setup.pollError');
  } finally { pending.value = undefined; }
}
watch(jobId, id => void poll(id), { immediate: true });
</script>

<template>
  <section class="host-setup" :aria-label="t('setup.title')">
    <strong>{{ t('setup.title') }} · {{ target.username }}@{{ target.host }}:{{ target.port }}</strong>
    <div v-if="!jobId" class="deploy-note">{{ t('setup.hint') }}</div>
    <div v-if="!jobId" class="deploy-toolbar deploy-controls">
      <label class="deploy-choice">{{ t('setup.mirror') }}
        <ElSelect v-model="mirror" :aria-label="t('setup.mirror')" :disabled="locked">
          <ElOption v-for="option in HostSetupMirrorSchema.options" :key="option" :value="option" :label="t('setup.mirror.' + option)" />
        </ElSelect>
      </label>
      <ElButton class="deploy-button" :disabled="locked" :loading="pending === 'plan'" @click="preview">{{ t('setup.plan') }}</ElButton>
    </div>
    <div v-if="pending === 'plan' || pending === 'execute'" role="status" class="deploy-note">{{ t('setup.loading.' + pending) }}</div>
    <template v-if="plan">
      <aside v-if="coexistence?.port80InUse" class="setup-coexistence">
        <strong role="status">{{ t('setup.portInUse', { owner: portOwner }) }}</strong>
        <div v-if="coexistence.suggestedProxyListen">
          {{ t(target.proxyListen === coexistence.suggestedProxyListen ? 'deploy.listen' : 'setup.suggestListen') }}
          · <code>{{ coexistence.suggestedProxyListen }}</code>
        </div>
        <div class="deploy-note">{{ t('setup.coexistHint') }}</div>
        <template v-if="coexistence.reverseProxySnippet">
          <div class="deploy-toolbar setup-snippet-header">
            <strong>{{ t('setup.snippet') }}</strong>
            <ElButton class="deploy-button" :loading="copyState === 'pending'" @click="copySnippet">
              <span aria-live="polite">{{ t(copyState === 'copied' ? 'setup.copied' : 'setup.copy') }}</span>
            </ElButton>
          </div>
          <div v-if="copyState === 'failed'" class="deploy-error" role="alert">{{ t('setup.copyError') }}</div>
          <pre class="deploy-preview setup-command" tabindex="0" :aria-label="t('setup.snippet')">{{ coexistence.reverseProxySnippet }}</pre>
        </template>
      </aside>
      <strong>{{ t('setup.commands') }} · {{ plan.distro }}</strong>
      <ol v-if="plan.steps.length" class="setup-commands">
        <li v-for="step in plan.steps" :key="step.id" class="setup-step">
          <ElButton text class="setup-summary" :aria-expanded="expandedSteps.has(step.id)"
            :aria-controls="disclosureId + '-' + step.id" @click="toggleStep(step.id)">
            <span class="setup-label">{{ label(step.id, step.summary) }}</span>
            <span aria-hidden="true" class="setup-chevron"></span>
          </ElButton>
          <Transition name="setup-expand">
            <div v-show="expandedSteps.has(step.id)" :id="disclosureId + '-' + step.id"
              class="setup-body" :inert="!expandedSteps.has(step.id)">
              <div class="setup-clip">
                <pre class="deploy-preview setup-command" tabindex="0" :aria-label="label(step.id, step.summary)">{{ step.command }}</pre>
              </div>
            </div>
          </Transition>
        </li>
      </ol>
      <div v-else class="deploy-note">{{ t('setup.empty') }}</div>
      <template v-if="plan.steps.length && plan.distro !== 'unknown'">
        <div class="deploy-note">{{ t('setup.risk') }}</div>
        <ElCheckbox v-model="confirmed" class="setup-check" :disabled="locked">{{ t('setup.reviewed') }}</ElCheckbox>
        <div class="deploy-toolbar">
          <ElButton class="deploy-button" type="primary" :loading="pending === 'execute'" :disabled="locked || !confirmed" @click="execute">
            {{ t('setup.confirm') }}
          </ElButton>
          <ElButton class="deploy-button" :disabled="locked" @click="reset">{{ t('cloud.cancel') }}</ElButton>
        </div>
      </template>
    </template>
    <template v-if="job || jobId">
      <div class="deploy-toolbar" role="status">
        <ElTag :type="job?.status === 'failed' ? 'danger' : job?.status === 'succeeded' ? 'success' : 'info'">
          {{ t('setup.status.' + (job?.status ?? 'pending')) }}
        </ElTag>
        <span v-if="job?.distro">{{ job.distro }}</span>
        <code>{{ job?.id ?? jobId }}</code>
      </div>
      <div v-if="job?.status === 'failed'" role="alert" class="deploy-error">
        {{ job.errorCode && t('deploy.error.' + job.errorCode) !== 'deploy.error.' + job.errorCode
          ? t('deploy.error.' + job.errorCode) : t('setup.failed') + ' ' + (job.errorCode ?? '') }}
      </div>
      <pre v-if="logs" role="log" class="deploy-preview" tabindex="0" :aria-label="t('setup.logs')">{{ logs }}</pre>
      <div v-else class="deploy-note">{{ t('deploy.stream.empty') }}</div>
    </template>
    <div v-if="error" class="deploy-toolbar">
      <div role="alert" class="deploy-error">{{ t(error) }}</div>
      <ElButton v-if="jobId" class="deploy-button" @click="poll(jobId)">{{ t('deploy.stream.reconnect') }}</ElButton>
    </div>
  </section>
</template>

<style scoped>
.host-setup {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; padding: 1rem;
  border: 1px solid var(--border-subtle); border-radius: var(--radius); font-size: .875rem;
}
.setup-coexistence {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: .625rem; padding: .875rem;
  background: color-mix(in srgb, var(--primary) 6%, var(--bg-surface));
  border: 1px solid color-mix(in srgb, var(--primary) 25%, var(--border-subtle)); border-radius: var(--radius);
}
.setup-snippet-header { justify-content: space-between; }
.setup-commands { display: grid; gap: .875rem; margin: 0; padding-left: 1.5rem; grid-template-columns: minmax(0, 1fr); }
.setup-step { min-width: 0; font-size: .8125rem; line-height: 1.7; }
.setup-summary {
  justify-content: flex-start; width: 100%; height: auto; min-height: 2.5rem;
  white-space: normal; text-align: left; color: var(--ink-primary);
}
.setup-label { line-height: 1.5; overflow-wrap: anywhere; }
.setup-chevron {
  flex: none; width: .5rem; height: .5rem; margin-left: .75rem; border: solid currentColor;
  border-width: 0 1.5px 1.5px 0; transform: rotate(-45deg); transition: transform var(--dur-base) var(--ease-spring);
}
.setup-summary[aria-expanded="true"] .setup-chevron { transform: rotate(45deg); }
.setup-body { display: grid; grid-template-rows: 1fr; grid-template-columns: minmax(0, 1fr); }
.setup-clip { min-width: 0; min-height: 0; overflow: hidden; }
/* 长命令保持单行，在命令块内部横向滚动，而不是在右侧被裁切。 */
.setup-command {
  max-width: 100%; min-width: 0; overflow-x: auto; white-space: pre; overflow-wrap: normal; word-break: normal;
  scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent;
}
.setup-expand-enter-active, .setup-expand-leave-active {
  transition: grid-template-rows var(--dur-base) var(--ease-spring), opacity var(--dur-fast) var(--ease-out);
}
.setup-expand-enter-from, .setup-expand-leave-to { grid-template-rows: 0fr; opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .setup-expand-enter-active, .setup-expand-leave-active, .setup-chevron { transition: none; }
}
.setup-check { white-space: normal; height: auto; }
</style>
