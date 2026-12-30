<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue';
import { ElButton, ElDialog, ElInput, ElInputNumber, ElOption, ElPopconfirm, ElSelect, ElTag } from 'element-plus';
import 'element-plus/theme-chalk/el-button.css';
import '../deploys/deploy-tables.css';
import 'element-plus/theme-chalk/el-input.css';
import 'element-plus/theme-chalk/el-input-number.css';
import 'element-plus/theme-chalk/el-dialog.css';
import 'element-plus/theme-chalk/el-select.css';
import 'element-plus/theme-chalk/el-option.css';
import 'element-plus/theme-chalk/el-popconfirm.css';
import 'element-plus/theme-chalk/el-tag.css';
import type { CloudAccount, CloudAccountCreate, CloudFirewallRule, CloudImportTarget, CloudInstance, CloudProviderMetadata } from '@forgekit/contracts';
import { CloudImportTargetSchema } from '@forgekit/contracts';
import {
  createCloudAccount, ensureCloudFirewall, importCloudTarget, listCloudAccounts, listCloudFirewall, listCloudInstances,
  listCloudProviders, removeCloudAccount, validateCloudAccount,
} from '../../api/cloud';
import { accessControls, type CloudError } from '../../api/cloud-error';
import { ProjectApiError } from '../../api/projects';
import { showToast } from '../../toast/toast';
import { useI18n } from '../../i18n/useI18n';

const scrolled = ref(false);
// 表单内的下拉只向下展开，避免贴近底部时向上翻转到凭据输入框上方。
const formSelectFallback: ('bottom-start' | 'bottom-end')[] = ['bottom-start', 'bottom-end'];
const props = defineProps<{ projectId: string; canManage: boolean }>();
const emit = defineEmits<{ imported: []; unauthorized: []; forbidden: [] }>();
const { t } = useI18n();

const providers = ref<CloudProviderMetadata[]>([]);
const catalogState = ref<'loading' | 'loaded' | 'error'>('loading');
const accounts = ref<CloudAccount[]>([]);
const selectedAccountId = ref('');
const region = ref('');
const instances = ref<CloudInstance[]>([]);
const instanceState = ref<'idle' | 'loading' | 'loaded'>('idle');
const loadingFirewall = ref(false);
const firewall = ref<CloudFirewallRule[]>([]);
const busy = ref(false);
const error = ref<string | CloudError>('');
const accountError = ref<string | CloudError>('');
const accountForm = reactive<CloudAccountCreate>({ provider: '', name: '', credentials: {}, defaultRegion: '' });
const importVisible = ref(false);
const importing = ref<CloudInstance | null>(null);
const importForm = reactive({ name: '', host: '', port: 22, username: 'deploy', hostKey: '', basePath: '/srv/forgekit', retention: 5, privateKey: '' });
const firewallInstance = ref<CloudInstance | null>(null);
const customPort = ref('');
let generation = 0;

const selectedAccount = computed(() => accounts.value.find((account) => account.id === selectedAccountId.value) ?? null);
const providerById = computed(() => new Map(providers.value.map(provider => [provider.id, provider])));
const selectedProvider = computed(() => providerById.value.get(selectedAccount.value?.provider ?? ''));
const discoverable = computed(() => providers.value.filter(provider => provider.supportsInstanceDiscovery && !provider.comingSoon));
const formProvider = computed(() => discoverable.value.find(provider => provider.id === accountForm.provider));
const regionOptions = computed(() => selectedProvider.value?.regions ?? []);

function maskedIdentifier(account: CloudAccount) {
  const field = providerById.value.get(account.provider)?.credentialFields.find(field => !field.secret);
  return field ? account.maskedCredentials[field.key] : undefined;
}

function chooseProvider(id: string) {
  accountError.value = '';
  accountForm.provider = id;
  // 不同厂商可能共用字段名，切换和关闭表单都必须清空原凭据。
  accountForm.credentials = {};
  accountForm.defaultRegion = formProvider.value?.regions[0]?.id ?? '';
  if (!id) accountForm.name = '';
}

function statusLabel(status: string) {
  const key = 'cloud.state.' + status.trim().toLowerCase();
  const label = t(key);
  return label === key ? t('cloud.state.unknown') : label;
}

function alertText(value: string | CloudError) {
  if (typeof value === 'string') return value;
  const reason = value.reason === 'provider_error' && value.providerCode === 'FirewallRuleLimitExceed'
    ? 'firewallLimit' : value.reason;
  return t('cloud.failure.' + reason, {
    provider: t('cloud.provider.' + value.provider), action: value.action, control: accessControls[value.provider],
  });
}

function failure(reason: unknown, destination = error): void {
  // 厂商的 IAM 拒绝和资源不存在不代表项目访问失效，保留表单及操作上下文。
  if (reason instanceof ProjectApiError && reason.cloudError) {
    destination.value = reason.cloudError;
    return;
  }
  destination.value = reason instanceof ProjectApiError ? reason.message : t('cloud.error');
  if (reason instanceof ProjectApiError && reason.status === 401) emit('unauthorized');
  if (reason instanceof ProjectApiError && [403, 404].includes(reason.status)) emit('forbidden');
}

async function refresh(): Promise<void> {
  const gen = generation;
  catalogState.value = 'loading';
  error.value = '';
  try {
    const [nextProviders, nextAccounts] = await Promise.all([listCloudProviders(props.projectId), listCloudAccounts(props.projectId)]);
    if (gen !== generation) return;
    providers.value = nextProviders.providers;
    accounts.value = nextAccounts;
    if (selectedAccountId.value && !selectedAccount.value) selectAccount('');
    catalogState.value = 'loaded';
  } catch (reason) {
    if (gen === generation) { catalogState.value = 'error'; failure(reason); }
  }
}

function selectAccount(id: string): void {
  selectedAccountId.value = id;
  const account = accounts.value.find((item) => item.id === id);
  region.value = account?.defaultRegion ?? '';
  resetInstances();
}

function resetInstances() {
  error.value = '';
  scrolled.value = false;
  instanceState.value = 'idle';
  instances.value = [];
  firewall.value = [];
  firewallInstance.value = null;
}

async function saveAccount(): Promise<void> {
  const provider = formProvider.value;
  if (!props.canManage || busy.value || !provider) return;
  accountError.value = '';
  const credentials: Record<string, string> = {};
  for (const field of provider.credentialFields) {
    const value = accountForm.credentials[field.key]?.trim();
    if (value) credentials[field.key] = value;
  }
  if (!accountForm.name.trim() || !accountForm.defaultRegion || provider.credentialFields.some(field => field.required && !credentials[field.key])) {
    accountError.value = t('cloud.accountError');
    return;
  }
  const gen = generation; busy.value = true;
  try {
    const account = await createCloudAccount(props.projectId, {
      provider: provider.id, name: accountForm.name.trim(), defaultRegion: accountForm.defaultRegion, credentials,
    });
    if (gen !== generation) return;
    chooseProvider('');
    await refresh();
    if (gen === generation && accounts.value.some(item => item.id === account.id)) selectAccount(account.id);
  } catch (reason) { if (gen === generation) failure(reason, accountError); }
  finally { if (gen === generation) busy.value = false; }
}

async function validateAccount(account: CloudAccount): Promise<void> {
  if (!props.canManage || busy.value) return;
  const gen = generation; busy.value = true; error.value = '';
  try {
    const chosen = account.id === selectedAccountId.value ? region.value : account.defaultRegion;
    await validateCloudAccount(props.projectId, account.id, chosen);
    if (gen === generation) showToast(t('cloud.validated'));
  } catch (reason) { if (gen === generation) failure(reason); }
  finally { if (gen === generation) busy.value = false; }
}

async function deleteAccount(accountId: string): Promise<void> {
  if (!props.canManage || busy.value) return;
  const gen = generation; busy.value = true; error.value = '';
  try {
    await removeCloudAccount(props.projectId, accountId);
    if (gen === generation) { if (selectedAccountId.value === accountId) selectAccount(''); await refresh(); }
  } catch (reason) { if (gen === generation) failure(reason); }
  finally { if (gen === generation) busy.value = false; }
}

async function loadInstances(): Promise<void> {
  if (!selectedAccount.value || busy.value) return;
  const gen = generation; busy.value = true; error.value = '';
  resetInstances();
  instanceState.value = 'loading';
  try {
    const result = await listCloudInstances(props.projectId, selectedAccount.value.id, region.value || selectedAccount.value.defaultRegion);
    if (gen === generation) { instances.value = result.instances; instanceState.value = 'loaded'; }
  } catch (reason) { if (gen === generation) { instanceState.value = 'idle'; failure(reason); } }
  finally { if (gen === generation) busy.value = false; }
}

function openImport(instance: CloudInstance): void {
  if (!props.canManage) return;
  error.value = '';
  importing.value = instance;
  Object.assign(importForm, { name: instance.name || instance.instanceId, host: instance.publicIp ?? '', port: 22, username: 'deploy', hostKey: '', basePath: '/srv/forgekit', retention: 5, privateKey: '' });
  importVisible.value = true;
}

async function submitImport(): Promise<void> {
  if (!selectedAccount.value || !importing.value || busy.value) return;
  const input: Partial<CloudImportTarget> = {
    name: importForm.name, port: importForm.port, username: importForm.username, hostKey: importForm.hostKey,
    basePath: importForm.basePath, retention: importForm.retention, privateKey: importForm.privateKey,
    ...(importForm.host ? { host: importForm.host } : {}),
  };
  const parsed = CloudImportTargetSchema.safeParse(input);
  if (!parsed.success) { error.value = t('cloud.importError'); return; }
  const gen = generation; busy.value = true; error.value = '';
  try {
    const target = await importCloudTarget(props.projectId, selectedAccount.value.id, importing.value.instanceId,
      region.value || selectedAccount.value.defaultRegion, parsed.data);
    if (gen !== generation) return;
    importVisible.value = false; importing.value = null;
    showToast(t('cloud.imported'));
    emit('imported');
  } catch (reason) { if (gen === generation) failure(reason); }
  finally { if (gen === generation) busy.value = false; }
}

async function openFirewall(instance: CloudInstance): Promise<void> {
  if (!selectedAccount.value) return;
  firewallInstance.value = instance;
  firewall.value = [];
  await loadFirewall();
}

async function loadFirewall(): Promise<void> {
  if (!selectedAccount.value || !firewallInstance.value) return;
  const gen = generation; busy.value = true; error.value = '';
  loadingFirewall.value = true;
  try {
    const result = await listCloudFirewall(props.projectId, selectedAccount.value.id, firewallInstance.value.instanceId,
      region.value || selectedAccount.value.defaultRegion);
    if (gen === generation) firewall.value = result.rules;
  } catch (reason) { if (gen === generation) failure(reason); }
  finally { if (gen === generation) { busy.value = false; loadingFirewall.value = false; } }
}

async function openPorts(ports: Array<{ protocol: 'TCP' | 'UDP'; port: string; remark?: string }>): Promise<void> {
  if (!selectedAccount.value || !firewallInstance.value || !props.canManage) return;
  const gen = generation; busy.value = true; error.value = '';
  try {
    await ensureCloudFirewall(props.projectId, selectedAccount.value.id, firewallInstance.value.instanceId,
      region.value || selectedAccount.value.defaultRegion, ports);
    if (gen === generation) await loadFirewall();
  } catch (reason) { if (gen === generation) failure(reason); }
  finally { if (gen === generation) busy.value = false; }
}

async function openCustomPort(): Promise<void> {
  const port = customPort.value.trim();
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) { error.value = t('cloud.portError'); return; }
  await openPorts([{ protocol: 'TCP', port }]);
}

function init(): void { ++generation; void refresh(); }
init();
onBeforeUnmount(() => { ++generation; });
</script>

<template>
  <section class="panel cloud-panel" :aria-label="t('cloud.section')">
    <h2>{{ t('cloud.section') }}</h2>
    <p>{{ t('cloud.intro') }}</p>
    <div v-if="error && !importVisible" role="alert" class="deploy-error">{{ alertText(error) }}</div>
    <p v-if="catalogState === 'loading'" role="status">{{ t('cloud.loadingCatalog') }}</p>
    <ElButton v-if="catalogState === 'error'" @click="refresh">{{ t('projects.retry') }}</ElButton>

    <div v-if="catalogState === 'loaded'" class="cloud-providers">
      <h3>{{ t('cloud.providers') }}</h3>
      <p v-if="!providers.length">{{ t('cloud.noProviders') }}</p>
      <article v-for="provider in providers" :key="provider.id" class="cloud-row" :data-provider="provider.id">
        <div class="cloud-description">
          <strong>{{ provider.name }}</strong>
          <small>{{ provider.description }}</small>
        </div>
        <ElTag v-if="provider.comingSoon" type="info">{{ t('cloud.comingSoon') }}</ElTag>
      </article>
    </div>

    <div v-if="catalogState === 'loaded'" class="cloud-accounts">
      <h3>{{ t('cloud.accounts') }}</h3>
      <ElButton v-if="canManage && discoverable.length" :disabled="busy || !!formProvider"
        @click="chooseProvider(discoverable[0]!.id)">{{ t('cloud.addAccount') }}</ElButton>
      <p v-if="!accounts.length">{{ t('cloud.noCloud') }}</p>
      <div v-for="account in accounts" :key="account.id" class="cloud-row cloud-account" :class="{ 'is-selected': account.id === selectedAccountId }">
        <button type="button" class="cloud-select" :aria-pressed="account.id === selectedAccountId" :disabled="busy" @click="selectAccount(account.id)">
          <strong>{{ account.name }}</strong>
          <small>{{ providerById.get(account.provider)?.name ?? account.provider }} · {{ account.defaultRegion }}
            <template v-if="maskedIdentifier(account)"> · <code>{{ maskedIdentifier(account) }}</code></template>
          </small>
        </button>
        <div v-if="canManage" class="deploy-toolbar">
          <ElButton class="deploy-button" :disabled="busy" @click="validateAccount(account)">{{ t('cloud.validate') }}</ElButton>
          <ElPopconfirm :title="t('cloud.deleteConfirm')" :confirm-button-text="t('cloud.delete')" :cancel-button-text="t('cloud.cancel')" @confirm="deleteAccount(account.id)">
            <template #reference><ElButton class="deploy-button" type="danger" plain :disabled="busy">{{ t('cloud.delete') }}</ElButton></template>
          </ElPopconfirm>
        </div>
      </div>

      <form v-if="formProvider && canManage" class="cloud-form" @submit.prevent="saveAccount">
        <label class="cloud-field">{{ t('cloud.provider') }}
          <ElSelect :model-value="accountForm.provider" :aria-label="t('cloud.provider')" :disabled="busy"
            placement="bottom-start" :fallback-placements="formSelectFallback" popper-class="cloud-form-select-popper" @update:model-value="chooseProvider">
            <ElOption v-for="provider in discoverable" :key="provider.id" :label="provider.name" :value="provider.id" />
          </ElSelect>
        </label>
        <label class="cloud-field">{{ t('cloud.accountName') }}
          <ElInput v-model="accountForm.name" :aria-label="t('cloud.accountName')" :disabled="busy" :maxlength="150" />
        </label>
        <label v-for="field in formProvider.credentialFields" :key="formProvider.id + ':' + field.key" class="cloud-field">{{ field.label }}
          <ElInput v-model="accountForm.credentials[field.key]" :aria-label="field.label" :placeholder="field.placeholder"
            :type="field.secret ? 'password' : 'text'" :disabled="busy" autocomplete="off" :maxlength="4096" />
        </label>
        <label class="cloud-field">{{ t('cloud.defaultRegion') }}
          <ElSelect v-model="accountForm.defaultRegion" :aria-label="t('cloud.defaultRegion')" :placeholder="t('cloud.region')" :disabled="busy"
            placement="bottom-start" :fallback-placements="formSelectFallback" popper-class="cloud-form-select-popper">
            <ElOption v-for="r in formProvider.regions" :key="r.id" :label="`${r.id} · ${r.name}`" :value="r.id" />
          </ElSelect>
        </label>
        <div v-if="accountError" role="alert" class="deploy-error">{{ alertText(accountError) }}</div>
        <div class="deploy-toolbar">
          <ElButton class="deploy-button" type="primary" native-type="submit" :loading="busy">{{ t('cloud.saveAccount') }}</ElButton>
          <ElButton class="deploy-button" :disabled="busy" @click="chooseProvider('')">{{ t('cloud.cancel') }}</ElButton>
        </div>
      </form>
    </div>

    <template v-if="catalogState === 'loaded' && selectedAccount && selectedProvider">
      <div class="cloud-instances">
        <h3>{{ t('cloud.instances') }}</h3>
        <div class="cloud-toolbar">
          <label class="cloud-region">{{ t('cloud.region') }}
            <ElSelect v-model="region" :aria-label="t('cloud.region')" @change="resetInstances" :placeholder="t('cloud.region')" :disabled="busy">
              <ElOption v-for="r in regionOptions" :key="r.id" :label="`${r.id} · ${r.name}`" :value="r.id" />
            </ElSelect>
          </label>
          <ElButton :disabled="busy || !region" :loading="busy" @click="loadInstances">{{ t('cloud.loadInstances') }}</ElButton>
        </div>
        <p v-if="instanceState === 'loading'" role="status">{{ t('cloud.loadingInstances') }}</p>
        <p v-else-if="instanceState === 'idle'">{{ t('cloud.waitingInstances') }}</p>
        <p v-else-if="!instances.length">{{ t('cloud.noInstances') }}</p>
        <div v-else class="deploy-table-scroll" tabindex="0" :class="{ 'is-scrolled': scrolled }"
          @scroll.passive="scrolled = ($event.currentTarget as HTMLElement).scrollLeft > 0">
          <table class="deploy-table" :aria-label="t('cloud.instances')">
            <thead><tr>
              <th class="deploy-cell deploy-cell--head">{{ t('cloud.instanceName') }}</th>
              <th class="deploy-cell deploy-cell--head">{{ t('cloud.instanceId') }}</th>
              <th class="deploy-cell deploy-cell--head deploy-cell--status">{{ t('cloud.status') }}</th>
              <th class="deploy-cell deploy-cell--head">{{ t('cloud.publicIp') }}</th>
              <th class="deploy-cell deploy-cell--head deploy-cell--actions">{{ t('cloud.actions') }}</th>
            </tr></thead>
            <tbody>
              <tr v-for="instance in instances" :key="instance.instanceId" class="deploy-data-row">
                <td class="deploy-cell">{{ instance.name }}</td>
                <td class="deploy-cell"><code>{{ instance.instanceId }}</code></td>
                <td class="deploy-cell deploy-cell--status">
                  <ElTag :title="instance.status" :type="instance.status.toLowerCase() === 'running' ? 'success' : 'info'">{{ statusLabel(instance.status) }}</ElTag>
                </td>
                <td class="deploy-cell">{{ instance.publicIp || t('cloud.noPublicIp') }}</td>
                <td class="deploy-cell deploy-cell--actions">
                  <div class="deploy-action-group">
                    <ElButton v-if="canManage" class="deploy-button" :disabled="busy" @click="openImport(instance)">{{ t('cloud.import') }}</ElButton>
                    <ElButton v-if="selectedProvider.supportsFirewallManagement" class="deploy-button" :disabled="busy" @click="openFirewall(instance)">{{ t('cloud.firewall') }}</ElButton>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-if="firewallInstance" class="cloud-firewall">
        <h3>{{ t('cloud.firewall') }} · {{ firewallInstance.instanceId }}</h3>
        <div class="cloud-toolbar">
          <ElButton v-if="canManage" :disabled="busy" @click="openPorts([{ protocol: 'TCP', port: '80' }])">{{ t('cloud.open80') }}</ElButton>
          <ElButton v-if="canManage" :disabled="busy" @click="openPorts([{ protocol: 'TCP', port: '443', remark: 'https' }])">{{ t('cloud.open443') }}</ElButton>
          <ElInput v-if="canManage" class="cloud-port" v-model="customPort" :aria-label="t('cloud.customPort')" :placeholder="t('cloud.customPort')" :disabled="busy" />
          <ElButton v-if="canManage" :disabled="busy" @click="openCustomPort">{{ t('cloud.openCustom') }}</ElButton>
        </div>
        <p v-if="loadingFirewall" role="status">{{ t('cloud.loadingRules') }}</p>
        <p v-else-if="!firewall.length">{{ t('cloud.firewallEmpty') }}</p>
        <div v-else class="deploy-table-scroll" tabindex="0">
          <table class="deploy-table" :aria-label="t('cloud.firewall')">
            <thead><tr>
              <th class="deploy-cell deploy-cell--head">{{ t('cloud.ruleProtocol') }}</th>
              <th class="deploy-cell deploy-cell--head deploy-cell--number">{{ t('cloud.rulePort') }}</th>
              <th class="deploy-cell deploy-cell--head">{{ t('cloud.ruleSource') }}</th>
              <th class="deploy-cell deploy-cell--head">{{ t('cloud.remark') }}</th>
            </tr></thead>
            <tbody>
              <tr v-for="rule in firewall" :key="rule.ruleId + ':' + rule.protocol">
                <td class="deploy-cell">{{ rule.protocol }}</td>
                <td class="deploy-cell deploy-cell--number">{{ rule.portRange }}</td>
                <td class="deploy-cell">{{ rule.sourceAddress || '—' }}</td>
                <td class="deploy-cell">{{ rule.remark || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <ElDialog v-model="importVisible" :title="t('cloud.importTitle')" :width="'min(560px, 92vw)'">
      <label>{{ t('cloud.instanceName') }}<ElInput v-model="importForm.name" :aria-label="t('deploy.name')" :disabled="busy" /></label>
      <label>{{ t('cloud.host') }}<ElInput v-model="importForm.host" :aria-label="t('cloud.host')" :disabled="busy" :placeholder="importing?.publicIp ?? ''" /></label>
      <label>{{ t('cloud.port') }}<ElInputNumber v-model="importForm.port" :aria-label="t('cloud.port')" :min="1" :max="65535" :disabled="busy" /></label>
      <label>{{ t('cloud.username') }}<ElInput v-model="importForm.username" :aria-label="t('cloud.username')" :disabled="busy" /></label>
      <label>{{ t('cloud.hostKey') }}<ElInput v-model="importForm.hostKey" :aria-label="t('cloud.hostKey')" type="textarea" :disabled="busy" /></label>
      <label>{{ t('cloud.basePath') }}<ElInput v-model="importForm.basePath" :aria-label="t('cloud.basePath')" :disabled="busy" /></label>
      <label>{{ t('cloud.retention') }}<ElInputNumber v-model="importForm.retention" :aria-label="t('cloud.retention')" :min="1" :max="50" :disabled="busy" /></label>
      <label>{{ t('cloud.privateKey') }}<ElInput v-model="importForm.privateKey" :aria-label="t('deploy.key')" type="textarea" :rows="4" autocomplete="off" :disabled="busy" /></label>
      <div v-if="error" role="alert" class="deploy-error">{{ alertText(error) }}</div>
      <template #footer>
        <ElButton :disabled="busy" @click="importVisible = false">{{ t('cloud.cancel') }}</ElButton>
        <ElButton type="primary" :loading="busy" @click="submitImport">{{ t('cloud.importConfirm') }}</ElButton>
      </template>
    </ElDialog>
  </section>
</template>

<style scoped>
.cloud-panel { min-width: 0; }
.cloud-panel h3 { margin: 1.5rem 0 .75rem; font-size: .875rem; }
.cloud-row { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; border-top: 1px solid var(--line, var(--border-subtle)); padding: .8rem 0; }
.cloud-description, .cloud-select { flex: 1 1 19rem; min-width: 0; overflow-wrap: anywhere; }
.cloud-account { padding: .875rem; margin-top: .75rem; border: 1px solid var(--border-subtle); border-radius: var(--radius); }
.cloud-row strong, .cloud-row small { display: block; }
.cloud-row small { color: var(--ink-secondary); font-size: .75rem; margin-top: .25rem; overflow-wrap: anywhere; }
.cloud-row code { font-family: var(--font-mono); font-size: .6875rem; }
.cloud-select { text-align: left; border: 0; background: transparent; color: inherit; padding: 0; }
.cloud-account.is-selected { background: var(--primary-soft); border-color: var(--primary-ring); }
.cloud-form { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; max-width: 560px; margin-top: .75rem; border: 1px solid var(--border-subtle); border-radius: var(--radius); padding: .9rem; }
.cloud-field { display: grid; grid-template-columns: minmax(0, 1fr); gap: .3rem; font-size: .75rem; color: var(--ink-secondary); }
.cloud-toolbar { display: flex; align-items: flex-end; gap: .75rem; flex-wrap: wrap; margin-bottom: .75rem; }
.cloud-toolbar .cloud-port { width: min(100%, 10rem); }
.cloud-region { display: grid; gap: .375rem; width: min(20rem, 100%); min-width: 0; font-size: .75rem; color: var(--ink-secondary); }
:deep(.el-dialog) { --el-bg-color: var(--bg-surface); --el-text-color-primary: var(--ink-primary); --el-text-color-regular: var(--ink-secondary); }
:deep(.el-dialog label) { display: block; margin: .9rem 0 .3rem; font-size: .75rem; color: var(--ink-secondary); }
</style>

<style>
/* 下拉浮层挂载在 body 下，需使用非 scoped 样式；限制高度并在列表内部滚动。 */
.cloud-form-select-popper .el-select-dropdown__wrap { max-height: min(280px, 60vh); }
</style>
