// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { ElOption, ElSelect } from 'element-plus';
import { useI18n } from '../src/i18n/useI18n';
import CloudHostsPanel from '../src/components/cloud/CloudHostsPanel.vue';
import { ProjectApiError } from '../src/api/projects';
import { initTheme } from '../src/theme/useTheme';
import {
  createCloudAccount, listCloudAccounts, listCloudFirewall, listCloudInstances, listCloudProviders, ensureCloudFirewall, validateCloudAccount,
} from '../src/api/cloud';

vi.mock('../src/api/cloud', () => ({
  listCloudProviders: vi.fn(), listCloudAccounts: vi.fn(), createCloudAccount: vi.fn(), removeCloudAccount: vi.fn(),
  validateCloudAccount: vi.fn(), listCloudInstances: vi.fn(), importCloudTarget: vi.fn(), listCloudFirewall: vi.fn(),
  ensureCloudFirewall: vi.fn(),
}));
vi.mock('../src/toast/toast', () => ({ showToast: vi.fn() }));

enableAutoUnmount(afterEach);
afterEach(() => { vi.unstubAllGlobals(); });
const id = '11111111-1111-4111-8111-111111111111';
const providers = [
  { id: 'jdcloud-lavm', name: '京东云轻量云主机', description: '发现并导入 LAVM 实例。', supportsInstanceDiscovery: true, supportsFirewallManagement: true,
    regions: [{ id: 'cn-north-1', name: '华北-北京' }, { id: 'cn-east-1', name: '华东-宿迁' }], credentialFields: [
      { key: 'accessKeyId', label: 'Access Key', secret: false, required: true }, { key: 'secretAccessKey', label: 'Secret Key', secret: true, required: true }] },
  { id: 'tencent-lighthouse', name: '腾讯云轻量应用服务器', description: '发现并导入 Lighthouse 实例。', supportsInstanceDiscovery: true, supportsFirewallManagement: true,
    regions: [{ id: 'ap-guangzhou', name: '华南地区（广州）' }, { id: 'ap-shanghai', name: '华东地区（上海）' }], credentialFields: [
      { key: 'secretId', label: 'SecretId', secret: false, required: true, placeholder: '腾讯云 SecretId' },
      { key: 'secretKey', label: 'SecretKey', secret: true, required: true, placeholder: '腾讯云 SecretKey' }] },
  { id: 'aliyun-swas', name: '阿里云轻量应用服务器', description: '发现并导入 SWAS 实例。', supportsInstanceDiscovery: true, supportsFirewallManagement: true,
    regions: [{ id: 'cn-hangzhou', name: '华东1（杭州）' }], credentialFields: [
      { key: 'accessKeyId', label: 'AccessKey ID', secret: false, required: true },
      { key: 'accessKeySecret', label: 'AccessKey Secret', secret: true, required: true }] },
  { id: 'generic-ssh', name: '通用 SSH 主机', description: '手动配置的 SSH 主机。', supportsInstanceDiscovery: false, supportsFirewallManagement: false,
    regions: [], credentialFields: [] },
];
const accounts = [{ id, projectId: id, provider: 'jdcloud-lavm', name: '我的京东云', defaultRegion: 'cn-north-1',
  maskedCredentials: { accessKeyId: 'AKID****3456', secretAccessKey: '********' }, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' }];
const tencent = { ...accounts[0]!, id: '22222222-2222-4222-8222-222222222222', provider: 'tencent-lighthouse', name: '生产环境',
  defaultRegion: 'ap-shanghai', maskedCredentials: { secretId: 'AKID****7890', secretKey: '********' } };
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
  const wrapper = mount(CloudHostsPanel, { attachTo: document.body, props: { projectId: id, canManage } });
  await flushPromises();
  return wrapper;
}

describe('CloudHostsPanel', () => {
  it('在卡片内展示四个厂商及说明，移除路线图与错误的 LAVM 标签', async () => {
    const wrapper = await render();
    expect(wrapper.get('.cloud-panel').exists()).toBe(true);
    for (const provider of providers) {
      const row = wrapper.get('[data-provider="' + provider.id + '"]');
      expect(row.text()).toContain(provider.name);
      expect(row.text()).toContain(provider.description);
      if (provider.id !== 'jdcloud-lavm') expect(row.text()).not.toContain('LAVM');
    }
    expect(wrapper.text()).not.toContain('后续将支持');
  });

  it('目录加载失败时可重试，加载中不显示空账号提示', async () => {
    vi.mocked(listCloudProviders).mockRejectedValueOnce(new Error('出错'));
    vi.mocked(listCloudAccounts).mockResolvedValue([]);
    const wrapper = mount(CloudHostsPanel, { props: { projectId: id, canManage: true } });
    expect(wrapper.get('[role="status"]').text()).toContain('正在加载');
    expect(wrapper.text()).not.toContain('尚未配置云账号');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain('重试');
    await wrapper.findAll('button').find(button => button.text() === '重试')!.trigger('click');
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('尚未配置云账号');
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
    await editable.findAll('button').find(button => button.text() === '保存账号')!.trigger('click');
    expect(editable.get('[role="alert"]').text()).toContain('请填写');
    expect(createCloudAccount).not.toHaveBeenCalled();
  });

  it('添加账号表单的厂商与默认地域下拉只向下展开，不向上遮挡凭据输入', async () => {
    const wrapper = await render();
    await wrapper.findAll('button').find(button => button.text() === '添加云账号')!.trigger('click');
    const selects = wrapper.get('.cloud-form').findAllComponents(ElSelect);
    expect(selects).toHaveLength(2);
    for (const select of selects) {
      expect(select.props('placement')).toBe('bottom-start');
      expect(select.props('fallbackPlacements')).toEqual(['bottom-start', 'bottom-end']);
      expect(select.props('popperClass')).toBe('cloud-form-select-popper');
    }
    expect(wrapper.find('select').exists()).toBe(false);
  });

  it('厂商选择器只允许可发现实例的厂商，按元数据更新凭据、地域并清空旧值', async () => {
    const wrapper = await render();
    await wrapper.findAll('button').find(button => button.text() === '添加云账号')!.trigger('click');
    const form = wrapper.get('.cloud-form');
    expect(form.find('select').exists()).toBe(false);
    const picker = form.findAllComponents(ElSelect)[0]!;
    expect(picker.findAllComponents(ElOption).map(option => option.props('value'))).toEqual([
      'jdcloud-lavm', 'tencent-lighthouse', 'aliyun-swas',
    ]);
    await form.get('input[aria-label="账号名称"]').setValue('生产环境');
    await form.get('input[aria-label="Access Key"]').setValue('旧标识');
    await form.get('input[aria-label="Secret Key"]').setValue('旧密钥');
    await picker.setValue('aliyun-swas');
    expect(form.get('input[aria-label="AccessKey ID"]').element).toHaveProperty('value', '');
    expect(form.get('input[aria-label="AccessKey Secret"]').attributes('type')).toBe('password');
    expect(form.text()).toContain('cn-hangzhou');
    await picker.setValue('tencent-lighthouse');
    expect(form.text()).not.toContain('AccessKey');
    const key = form.get('input[aria-label="SecretKey"]');
    expect(key.attributes('type')).toBe('password');
    expect(key.attributes('placeholder')).toBe('腾讯云 SecretKey');
    expect(form.get('input[aria-label="SecretId"]').attributes('type')).toBe('text');
    await form.get('input[aria-label="SecretId"]').setValue('标识');
    await key.setValue('密钥');
    const region = form.findAllComponents(ElSelect)[1]!;
    expect(region.props('modelValue')).toBe('ap-guangzhou');
    await region.setValue('ap-shanghai');
    vi.mocked(createCloudAccount).mockResolvedValue(tencent);
    vi.mocked(listCloudAccounts).mockResolvedValue([...accounts, tencent]);
    await form.findAll('button').find(button => button.text() === '保存账号')!.trigger('click');
    await flushPromises();
    expect(createCloudAccount).toHaveBeenCalledWith(id, {
      provider: 'tencent-lighthouse', name: '生产环境', defaultRegion: 'ap-shanghai', credentials: { secretId: '标识', secretKey: '密钥' },
    });
    expect(wrapper.find('.cloud-form').exists()).toBe(false);
    expect(wrapper.get('.cloud-account.is-selected').text()).toContain('腾讯云轻量应用服务器');
    expect(wrapper.get('.cloud-account.is-selected').text()).toContain('AKID****7890');
    expect(wrapper.get('.cloud-account.is-selected').text()).not.toContain('********');
    expect(wrapper.findAllComponents(ElOption).map(option => option.props('value'))).toEqual(['ap-guangzhou', 'ap-shanghai']);
    expect(wrapper.getComponent(ElSelect).props('modelValue')).toBe('ap-shanghai');
    await wrapper.findAll('button').find(button => button.text() === '校验')!.trigger('click');
    expect(validateCloudAccount).toHaveBeenCalledWith(id, id, 'cn-north-1');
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

  it('取消后重新添加阿里云账号，清空先前输入并仅提交该厂商字段', async () => {
    const wrapper = await render();
    const click = (label: string) => wrapper.findAll('button').find(button => button.text() === label)!.trigger('click');
    await click('添加云账号');
    await wrapper.get('input[aria-label="Secret Key"]').setValue('取消的密钥');
    await click('取消');
    await click('添加云账号');
    expect(wrapper.get('input[aria-label="Secret Key"]').element).toHaveProperty('value', '');
    await wrapper.getComponent(ElSelect).setValue('aliyun-swas');
    await wrapper.get('input[aria-label="账号名称"]').setValue('测试环境');
    await wrapper.get('input[aria-label="AccessKey ID"]').setValue('示例标识');
    await wrapper.get('input[aria-label="AccessKey Secret"]').setValue('示例密钥');
    vi.mocked(createCloudAccount).mockRejectedValueOnce(new Error('不可回显的错误内容'));
    await click('保存账号');
    await flushPromises();
    expect(createCloudAccount).toHaveBeenCalledWith(id, {
      provider: 'aliyun-swas', name: '测试环境', defaultRegion: 'cn-hangzhou',
      credentials: { accessKeyId: '示例标识', accessKeySecret: '示例密钥' },
    });
    expect(wrapper.get('.cloud-form [role="alert"]').text()).toBe('云主机服务暂不可用，请重试。');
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

describe('云主机操作失败', () => {
  it.each([
    ['invalid_credentials', '密钥 ID', 'key ID'],
    ['signature_mismatch', '签名', 'signature'],
    ['missing_permission', '访问控制（IAM）', 'JD Cloud IAM'],
    ['clock_skew', '同步', 'Synchronize'],
    ['key_expired_or_disabled', '已过期或停用', 'expired or is disabled'],
    ['rate_limited', '请求频率', 'request rate'],
    ['region_or_service_not_enabled', '开通', 'Enable the service'],
    ['not_found', '未找到资源', 'find the resource'],
    ['network_unavailable', '出站网络', 'outbound connectivity'],
    ['provider_error', '服务状态', 'service status'],
  ])('校验账号时在原面板展示 %s 的中英文指引，不清空项目', async (reason, zh, en) => {
    const { validateCloudAccount: validate } = await vi.importActual<typeof import('../src/api/cloud')>('../src/api/cloud');
    vi.mocked(validateCloudAccount).mockImplementationOnce(validate);
    const action = 'lavm:describeInstances';
    const status = reason === 'missing_permission' ? 403 : reason === 'not_found' ? 404 : 400;
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({
      message: 'API 通用提示', cloudError: { reason, action, provider: 'jdcloud-lavm', providerCode: 'SensitiveCode', message: 'SensitiveMessage' },
    }, { status })));
    const wrapper = await render();
    await wrapper.findAll('button').find(button => button.text() === '校验')!.trigger('click');
    await flushPromises();
    const alert = wrapper.get('.cloud-panel [role="alert"]');
    expect(alert.text()).toContain(zh);
    expect(alert.text()).toContain(action);
    expect(wrapper.emitted('forbidden')).toBeUndefined();
    expect(wrapper.emitted('unauthorized')).toBeUndefined();
    expect(wrapper.text()).not.toContain('Sensitive');
    expect(wrapper.text()).not.toContain('API 通用提示');
    useI18n().setLocale('en');
    await flushPromises();
    expect(alert.text()).toContain(en);
    expect(alert.text()).toContain(action);
  });

  it.each([
    ['tencent-lighthouse', 'lighthouse:DescribeInstances', '腾讯云访问控制（CAM）'],
    ['aliyun-swas', 'swas:ListInstances', '阿里云访问控制（RAM）'],
  ] as const)('加载实例时给出 %s 对应的访问控制入口', async (provider, action, hint) => {
    vi.mocked(listCloudInstances).mockRejectedValueOnce(new ProjectApiError('权限不足', 403, {
      reason: 'missing_permission', provider, action,
    }));
    const wrapper = await render();
    await wrapper.get('.cloud-select').trigger('click');
    await wrapper.findAll('button').find(button => button.text() === '加载实例')!.trigger('click');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain(hint);
    expect(wrapper.get('[role="alert"]').text()).toContain(action);
    expect(wrapper.emitted('forbidden')).toBeUndefined();
  });

  it('保留防火墙配额提示', async () => {
    vi.mocked(listCloudFirewall).mockRejectedValueOnce(new ProjectApiError('规则已满', 400, {
      reason: 'provider_error', action: 'swas:ListFirewallRules', provider: 'aliyun-swas', providerCode: 'FirewallRuleLimitExceed',
    }));
    const wrapper = await render();
    await wrapper.get('.cloud-select').trigger('click');
    for (const label of ['加载实例', '防火墙规则']) {
      await wrapper.findAll('button').find(button => button.text() === label)!.trigger('click');
      await flushPromises();
    }
    expect(wrapper.get('[role="alert"]').text()).toContain('防火墙规则数量已达上限');
  });

  it.each([[401, 'unauthorized'], [403, 'forbidden'], [404, 'forbidden']] as const)('仍按原逻辑处理项目访问失败 %s', async (status, event) => {
    vi.mocked(validateCloudAccount).mockRejectedValueOnce(new ProjectApiError('无法访问项目', status));
    const wrapper = await render();
    await wrapper.findAll('button').find(button => button.text() === '校验')!.trigger('click');
    await flushPromises();
    expect(wrapper.emitted(event)).toHaveLength(1);
    expect(wrapper.get('[role="alert"]').text()).toBe('无法访问项目');
  });
});
