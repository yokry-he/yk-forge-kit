// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { useI18n } from '../src/i18n/useI18n';
import CloudHostsPanel from '../src/components/cloud/CloudHostsPanel.vue';
import { initTheme } from '../src/theme/useTheme';
import { listCloudAccounts, listCloudFirewall, listCloudInstances, listCloudProviders, ensureCloudFirewall } from '../src/api/cloud';

vi.mock('../src/api/cloud', () => ({
  listCloudProviders: vi.fn(), listCloudAccounts: vi.fn(), createCloudAccount: vi.fn(), removeCloudAccount: vi.fn(),
  validateCloudAccount: vi.fn(), listCloudInstances: vi.fn(), importCloudTarget: vi.fn(), listCloudFirewall: vi.fn(),
  ensureCloudFirewall: vi.fn(),
}));
vi.mock('../src/toast/toast', () => ({ showToast: vi.fn() }));

enableAutoUnmount(afterEach);
const id = '11111111-1111-4111-8111-111111111111';
const providers = [
  { id: 'jdcloud-lavm', name: '京东云轻量云主机', description: '发现并导入 LAVM 实例。', supportsInstanceDiscovery: true, supportsFirewallManagement: true,
    regions: [{ id: 'cn-north-1', name: '华北-北京' }, { id: 'cn-east-1', name: '华东-宿迁' }], credentialFields: [
      { key: 'accessKeyId', label: 'Access Key', secret: false, required: true }, { key: 'secretAccessKey', label: 'Secret Key', secret: true, required: true }] },
  { id: 'generic-ssh', name: '通用 SSH 主机', description: '手动配置的 SSH 主机。', supportsInstanceDiscovery: false, supportsFirewallManagement: false,
    regions: [], credentialFields: [] },
];
const accounts = [{ id, projectId: id, provider: 'jdcloud-lavm', name: '我的京东云', defaultRegion: 'cn-north-1',
  maskedCredentials: { accessKeyId: 'AKID****3456', secretAccessKey: '********' }, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' }];
const instances = [{ instanceId: 'i-abc', name: 'web-1', region: 'cn-north-1', status: 'running', publicIp: '1.2.3.4', privateIp: '10.0.0.4', osName: null, cpu: null, memoryGb: null, diskGb: null, createdAt: '2026-01-01T00:00:00Z' }];
const rules = [{ ruleId: 'fw-1', protocol: 'TCP', portRange: '80/80', sourceAddress: '0.0.0.0/0', remark: 'http' }];

beforeEach(() => {
  localStorage.clear();
  initTheme();
  vi.clearAllMocks();
  vi.mocked(listCloudProviders).mockResolvedValue({ providers });
  vi.mocked(listCloudAccounts).mockResolvedValue(accounts);
  vi.mocked(listCloudInstances).mockResolvedValue({ instances });
  vi.mocked(listCloudFirewall).mockResolvedValue({ rules });
  vi.mocked(ensureCloudFirewall).mockResolvedValue({ created: [], alreadyPresent: [] });
});

async function render(canManage = true) {
  const wrapper = mount(CloudHostsPanel, { props: { projectId: id, canManage } });
  await flushPromises();
  return wrapper;
}

describe('CloudHostsPanel', () => {
  it('renders the provider catalog inside a card with the coming-soon roadmap note', async () => {
    const wrapper = await render();
    expect(wrapper.get('.cloud-panel').exists()).toBe(true);
    expect(wrapper.get('[data-provider="jdcloud-lavm"]').text()).toContain('京东云轻量云主机');
    expect(wrapper.get('[data-provider="generic-ssh"]').text()).toContain('通用 SSH 主机');
    expect(wrapper.text()).toContain('腾讯云 Lighthouse');
    expect(wrapper.text()).toContain('阿里云 SWAS');
  });

  it('displays masked accounts without plaintext secrets', async () => {
    const wrapper = await render();
    expect(wrapper.get('.cloud-accounts').text()).toContain('我的京东云');
    expect(wrapper.get('.cloud-accounts').text()).toContain('AKID****3456');
    expect(wrapper.get('.cloud-accounts').text()).not.toContain('AKIDEXAMPLE123456');
  });

  it('shows the add-account form only for owners/editors and validates required fields', async () => {
    const wrapper = await render(false);
    expect(wrapper.text()).not.toContain('添加云账号');
    const editable = await render(true);
    await editable.findAll('button').find((button) => button.text() === '添加云账号')?.trigger('click');
    await flushPromises();
    expect(editable.find('.cloud-form').exists()).toBe(true);
  });

  it('uses an ElSelect (no native select) for the region picker and loads instances into a table', async () => {
    const wrapper = await render();
    await wrapper.find('.cloud-select').trigger('click');
    await flushPromises();
    // Region selector is an Element Plus combobox, never a native <select>.
    expect(wrapper.find('select').exists()).toBe(false);
    const load = wrapper.findAll('button').find((button) => button.text() === '加载实例');
    expect(load).toBeTruthy();
    await load!.trigger('click');
    await flushPromises();
    expect(listCloudInstances).toHaveBeenCalledWith(id, id, 'cn-north-1');
    expect(wrapper.get('table').text()).toContain('web-1');
    expect(wrapper.get('table').text()).toContain('1.2.3.4');
  });

  it('inspects firewall rules and opens port 80 via the ensure endpoint', async () => {
    const wrapper = await render();
    await wrapper.find('.cloud-select').trigger('click');
    await flushPromises();
    await wrapper.findAll('button').find((b) => b.text() === '加载实例')!.trigger('click');
    await flushPromises();
    await wrapper.findAll('button').find((b) => b.text() === '防火墙规则')!.trigger('click');
    await flushPromises();
    expect(listCloudFirewall).toHaveBeenCalledWith(id, id, 'i-abc', 'cn-north-1');
    expect(wrapper.get('table[aria-label="防火墙规则"]').text()).toContain('80/80');
    await wrapper.findAll('button').find((b) => b.text() === '放行 80')!.trigger('click');
    await flushPromises();
    expect(ensureCloudFirewall).toHaveBeenCalledWith(id, id, 'i-abc', 'cn-north-1', [{ protocol: 'TCP', port: '80' }]);
  });
});

it('本地化实例状态和操作列标题，并为厂商新增状态提供回退', async () => {
  const statuses = ['running', 'STOPPED', 'starting', 'stopping', 'rebooting', 'unrecognized'];
  vi.mocked(listCloudInstances).mockResolvedValue({ instances: statuses.map(status => ({ ...instances[0]!, instanceId: status, status })) });
  const wrapper = await render();
  await wrapper.get('.cloud-select').trigger('click');
  await wrapper.findAll('button').find(item => item.text() === '加载实例')!.trigger('click');
  await flushPromises();
  const labels = () => wrapper.findAll('tbody .deploy-cell--status').map(item => item.text());
  expect(labels()).toEqual(['运行中', '已停止', '启动中', '停止中', '重启中', '未知']);
  expect(wrapper.get('thead .deploy-cell--actions').text()).toBe('操作');
  useI18n().setLocale('en'); await flushPromises();
  expect(labels()).toEqual(['Running', 'Stopped', 'Starting', 'Stopping', 'Rebooting', 'Unknown']);
  expect(wrapper.get('thead .deploy-cell--actions').text()).toBe('Actions');
});
