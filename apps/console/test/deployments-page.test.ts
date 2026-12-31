// @vitest-environment jsdom
import { computed, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { DEPLOY_TIMEOUT_DEFAULTS, BuildSchema, DeployAnalysisSchema, DeployTargetSchema, DeploymentSchema, HostSetupJobSchema, StackReasonSchema } from '@forgekit/contracts';
import { ElSelect } from 'element-plus';
import { translate, useI18n } from '../src/i18n/useI18n';
import { createRuntimeSession } from '../src/api/runtime-logs';
import DeploymentsPage from '../src/views/DeploymentsPage.vue';
import { listBuilds } from '../src/api/builds';
import { analyzeDeploySource, applyDeployRecommendation, executeHostSetup, getHostSetupJob, listHostSetupLogs, planHostSetup,
  getDeployTimeoutDefaults, listDeployTargets, listDeployments, saveDeployTarget, rollbackDeployment, preflightDeployTarget, listDeployReleases } from '../src/api/deploys';
import { ProjectApiError } from '../src/api/projects';
vi.mock('../src/api/builds', () => ({ listBuilds: vi.fn() }));
vi.mock('../src/api/deploys', async importOriginal => ({ ...await importOriginal<typeof import('../src/api/deploys')>(),
  getDeployTimeoutDefaults: vi.fn(), analyzeDeploySource: vi.fn(), applyDeployRecommendation: vi.fn(), planHostSetup: vi.fn(),
  executeHostSetup: vi.fn(), getHostSetupJob: vi.fn(), listHostSetupLogs: vi.fn(),
  preflightDeployTarget: vi.fn(), listDeployReleases: vi.fn(), listDeployTargets: vi.fn(), listDeployments: vi.fn(), saveDeployTarget: vi.fn(), removeDeployTarget: vi.fn(), rollbackDeployment: vi.fn(), getDeployment: vi.fn() }));
vi.mock('../src/api/runtime-logs', () => ({ createRuntimeSession: vi.fn(), cancelRuntimeSession: vi.fn() }));
vi.mock('../src/components/runtime/RuntimeLogViewer.vue', () => ({ default: { template: '<pre>{{ sessionId }}</pre>', props: ['projectId', 'sessionId'] } }));
const access = vi.hoisted(() => ({ role: 'editor' }));
const id = '11111111-1111-4111-8111-111111111111', jobId = '22222222-2222-4222-8222-222222222222';
vi.mock('../src/composables/useBuildProjectAccess', () => ({ useBuildProjectAccess: () => ({
  project: ref({ id: '11111111-1111-4111-8111-111111111111', slug: 'site' }), accessVerified: ref(true), error: ref(''), loading: ref(false), canRun: computed(() => access.role === 'editor'),
}) }));
vi.mock('../src/components/deploys/DeployLogViewer.vue', () => ({ default: { template: '<pre>历史部署日志</pre>', props: ['projectId', 'deploymentId'] } }));
enableAutoUnmount(afterEach);
const target = DeployTargetSchema.parse({ id, projectId: id, kind: 'ssh', proxyListen: null, name: '站点主机', host: 'example.com', port: 22, username: 'deploy',
  hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site', retention: 2, createdBy: id, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' });
const job = DeploymentSchema.parse({ id: jobId, projectId: id, buildId: id, environmentId: id, deployTargetId: id, status: 'succeeded',
  action: 'deploy', releaseId: jobId, retained: true, startedAt: null, finishedAt: null, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' });
async function render(selected = '', attachTo?: HTMLElement) {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/projects/:slug/deployments/:deploymentId?', name: 'project-deployments', component: DeploymentsPage },
    { path: '/projects/:slug', name: 'project-detail', component: { template: '<div />' } },
    { path: '/projects/:slug/builds', name: 'project-builds', component: { template: '<div />' } },
    { path: '/projects/:slug/domains/:operationId?', name: 'project-domains', component: { template: '<div />' } },
  ] });
  await router.push('/projects/site/deployments' + selected); await router.isReady();
  const wrapper = mount(DeploymentsPage, { attachTo, global: { plugins: [router], stubs: { ElPopconfirm: { template: '<span><slot name="reference" /><button class="confirm" @click="$emit(\'confirm\')">确认操作</button></span>' } } } });
  await flushPromises(); return wrapper;
}
function button(wrapper: Awaited<ReturnType<typeof render>>, text: string) { return wrapper.findAll('button').find(button => button.text() === text)!; }
beforeEach(() => {
  vi.clearAllMocks(); vi.mocked(listBuilds).mockResolvedValue([]); useI18n().setLocale('zh-CN'); access.role = 'editor'; vi.mocked(listDeployTargets).mockResolvedValue([target]); vi.mocked(listDeployments).mockResolvedValue([job]);
  vi.mocked(getDeployTimeoutDefaults).mockResolvedValue({ ...DEPLOY_TIMEOUT_DEFAULTS, build: 2100 });
  vi.mocked(saveDeployTarget).mockResolvedValue(target); vi.mocked(rollbackDeployment).mockResolvedValue({ ...job, id });
});
describe('Chinese deployment console', () => {
  it('edits without requiring a replacement private key and clears the draft after saving', async () => {
    const wrapper = await render(); await button(wrapper, '编辑').trigger('click');
    expect(wrapper.get('a[href="/projects/site/domains"]').text()).toBe('管理自定义域名与 HTTPS');
    expect(wrapper.text()).toContain('留空保持原密钥');
    await wrapper.get('input[aria-label="名称"]').setValue('新的名称');
    await wrapper.get('form').trigger('submit'); await flushPromises();
    expect(saveDeployTarget).toHaveBeenCalledWith(id, id, expect.objectContaining({ name: '新的名称', privateKey: undefined }));
    expect(wrapper.find('textarea[aria-label="SSH 私钥"]').exists()).toBe(false);
  });
  it('shows history and logs, provides rollback for retained releases, and hides writes for viewers', async () => {
    const wrapper = await render('/' + jobId);
    expect(wrapper.text()).toContain('历史部署日志'); expect(wrapper.text()).toContain('部署成功');
    expect(wrapper.text()).toContain('回滚到此版本');
    await wrapper.findAll('button.confirm').at(-1)!.trigger('click'); await flushPromises();
    expect(rollbackDeployment).toHaveBeenCalledWith(id, jobId);
    wrapper.unmount(); access.role = 'viewer'; const viewer = await render();
    for (const text of ['添加目标', '编辑', '删除', '回滚到此版本']) expect(viewer.text()).not.toContain(text);
    expect(viewer.text()).toContain('站点主机');
  });
  it('clears visible target and history data when access is revoked', async () => {
    const wrapper = await render(); vi.mocked(listDeployTargets).mockRejectedValueOnce(new ProjectApiError('权限已撤销', 403));
    await button(wrapper, '刷新').trigger('click'); await flushPromises();
    expect(wrapper.text()).not.toContain('站点主机'); expect(wrapper.text()).toContain('权限已撤销');
  });
  it('offers recovery to the SQL-current retained release after a later deployment fails', async () => {
    vi.mocked(listDeployTargets).mockResolvedValue([{ ...target, currentReleaseId: job.releaseId }]);
    vi.mocked(listDeployments).mockResolvedValue([{ ...job, id, releaseId: id, status: 'failed', retained: false }, job]);
    const wrapper = await render();
    expect(wrapper.text()).toContain('当前版本（数据库记录）');
    expect(wrapper.text()).toContain('数据库记录可能与主机不一致');
    expect(wrapper.findAll('button').filter(button => button.text() === '回滚到此版本')).toHaveLength(1);
    await wrapper.findAll('button.confirm').at(-1)!.trigger('click'); await flushPromises();
    expect(rollbackDeployment).toHaveBeenCalledWith(id, jobId);
  });
  it('disables rollback while a target is active and hides it for removed targets or pruned releases', async () => {
    vi.mocked(listDeployments).mockResolvedValue([{ ...job, id, status: 'running', retained: false }, job]);
    const wrapper = await render();
    expect(button(wrapper, '回滚到此版本').attributes('disabled')).toBeDefined();
    vi.mocked(listDeployTargets).mockResolvedValue([]);
    await button(wrapper, '刷新').trigger('click'); await flushPromises();
    expect(wrapper.text()).not.toContain('回滚到此版本');
    vi.mocked(listDeployTargets).mockResolvedValue([target]);
    vi.mocked(listDeployments).mockResolvedValue([{ ...job, retained: false }]);
    await button(wrapper, '刷新').trigger('click'); await flushPromises();
    expect(wrapper.text()).not.toContain('回滚到此版本');
  });
});

describe('多技术栈 SSH 发布', () => {
  it('新建时按阶段继承默认值，只提交显式超时和选定的镜像预设', async () => {
    const wrapper = await render();
    await button(wrapper, '添加目标').trigger('click');
    expect(wrapper.find('.deploy-build').exists()).toBe(false);
    expect(getDeployTimeoutDefaults).not.toHaveBeenCalled();
    wrapper.getComponent(ElSelect).vm.$emit('update:modelValue', 'container');
    await flushPromises();
    const fields = wrapper.get('.deploy-build');
    expect(getDeployTimeoutDefaults).toHaveBeenCalledWith(id);
    const timeout = fields.get('input[aria-label="安装依赖与构建镜像"]');
    expect(timeout.attributes('placeholder')).toBe('2100');
    expect(fields.getComponent(ElSelect).props('modelValue')).toBe('disabled');
    expect(fields.find('select').exists()).toBe(false);
    fields.getComponent(ElSelect).vm.$emit('change', 'china');
    await wrapper.get('input[aria-label="名称"]').setValue('容器站点');
    await wrapper.get('input[aria-label="主机 IPv4 或域名"]').setValue('example.com');
    await wrapper.get('textarea[aria-label="主机公钥"]').setValue(target.hostKey!);
    await wrapper.get('textarea[aria-label="SSH 私钥"]').setValue('-----BEGIN PRIVATE KEY-----fixture-----END PRIVATE KEY-----');
    expect(fields.text()).toContain('https://registry.npmmirror.com');
    await timeout.setValue('7201');
    await wrapper.get('form').trigger('submit');
    expect(saveDeployTarget).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('请按各阶段标注的范围填写整数秒');
    await timeout.setValue('3000');
    await wrapper.get('form').trigger('submit'); await flushPromises();
    expect(saveDeployTarget).toHaveBeenCalledWith(id, undefined, expect.objectContaining({
      timeouts: { build: 3000 }, mirrors: { preset: 'china' },
    }));
  });
  it('编辑时回显自定义源，拒绝带凭据的地址，清空超时恢复继承', async () => {
    const edited = DeployTargetSchema.parse({ ...target, mode: 'compose', timeouts: { pull: 700 },
      mirrors: { preset: 'custom', urls: { npm: 'https://npm.example.org' } } });
    vi.mocked(listDeployTargets).mockResolvedValue([edited]);
    vi.mocked(getDeployTimeoutDefaults).mockRejectedValueOnce(new ProjectApiError('timeout', 503));
    const wrapper = await render();
    await button(wrapper, '编辑').trigger('click'); await flushPromises();
    const fields = wrapper.get('.deploy-build');
    expect(fields.text()).toContain('暂时无法读取默认值');
    await fields.get('button').trigger('click'); await flushPromises();
    const timeout = fields.get<HTMLInputElement>('input[aria-label="拉取镜像"]');
    expect(timeout.element.value).toBe('700');
    expect(timeout.attributes('placeholder')).toBe('600');
    await timeout.setValue('');
    const npm = fields.get<HTMLInputElement>('input[aria-label="npm / pnpm / Yarn"]');
    expect(npm.element.value).toBe('https://npm.example.org');
    await npm.setValue('https://token@example.org');
    await wrapper.get('form').trigger('submit');
    expect(fields.text()).toContain('有效的 HTTP(S) 镜像地址');
    expect(saveDeployTarget).not.toHaveBeenCalled();
    useI18n().setLocale('en'); await flushPromises();
    expect(fields.text()).toContain('Build and pull mirrors');
    await npm.setValue('https://npm.new.example.org');
    await wrapper.get('form').trigger('submit'); await flushPromises();
    expect(saveDeployTarget).toHaveBeenCalledWith(id, id, expect.objectContaining({
      timeouts: null, mirrors: { preset: 'custom', urls: { npm: 'https://npm.new.example.org' } },
    }));
    expect(edited.mirrors).toEqual({ preset: 'custom', urls: { npm: 'https://npm.example.org' } });
  });
  it('创建目标时校验代理监听地址，通过后保留 IPv6 方括号', async () => {
    const wrapper = await render();
    await button(wrapper, '添加目标').trigger('click');
    wrapper.getComponent(ElSelect).vm.$emit('update:modelValue', 'container');
    await wrapper.get('input[aria-label="名称"]').setValue('容器站点');
    await wrapper.get('input[aria-label="主机 IPv4 或域名"]').setValue('example.com');
    await wrapper.get('textarea[aria-label="主机公钥"]').setValue(target.hostKey!);
    await wrapper.get('textarea[aria-label="SSH 私钥"]').setValue('-----BEGIN PRIVATE KEY-----fixture-----END PRIVATE KEY-----');
    const input = wrapper.get('input[aria-label="代理监听地址（选填）"]');
    expect(input.attributes('placeholder')).toBe('127.0.0.1:18090');
    await input.setValue('localhost:18090;');
    await wrapper.get('form').trigger('submit');
    expect(saveDeployTarget).not.toHaveBeenCalled();
    expect(wrapper.get('.deploy-error').text()).toContain('[IPv6]:端口');
    await input.setValue('[::1]:18090');
    await wrapper.get('form').trigger('submit'); await flushPromises();
    expect(saveDeployTarget).toHaveBeenCalledWith(id, undefined, expect.objectContaining({ mode: 'container', proxyListen: '[::1]:18090' }));
  });
  it('在目标行及编辑表单回显监听地址，清空后显式提交 null', async () => {
    const proxyListen = '127.0.0.1:18090';
    vi.mocked(listDeployTargets).mockResolvedValue([{ ...target, mode: 'compose', proxyListen }]);
    const wrapper = await render();
    expect(wrapper.get('.deploy-target').text()).toContain('代理监听地址 · ' + proxyListen);
    await button(wrapper, '编辑').trigger('click');
    const input = wrapper.get<HTMLInputElement>('input[aria-label="代理监听地址（选填）"]');
    expect(input.element.value).toBe(proxyListen);
    await input.setValue('');
    await wrapper.get('form').trigger('submit'); await flushPromises();
    expect(saveDeployTarget).toHaveBeenCalledWith(id, id, expect.objectContaining({ mode: 'compose', proxyListen: null }));
  });
  it('在导入的目标上使用主题下拉框选择模式，仅提交所选模式的配置', async () => {
    vi.mocked(listDeployments).mockResolvedValue([]);
    const wrapper = await render();
    await button(wrapper, '编辑').trigger('click');
    const mode = wrapper.getComponent(ElSelect);
    expect(wrapper.find('select').exists()).toBe(false);
    expect(mode.props('disabled')).toBe(false);
    expect(mode.props('modelValue')).toBe('static');
    expect(wrapper.find('[aria-label="健康检查路径"]').exists()).toBe(false);
    mode.vm.$emit('update:modelValue', 'container'); await flushPromises();
    expect(wrapper.get<HTMLInputElement>('input[aria-label="健康检查路径"]').element.value).toBe('/health');
    await wrapper.get('input[aria-label="预构建镜像（选填）"]').setValue('team/app:v2');
    await wrapper.get('input[aria-label="健康检查路径"]').setValue('/ready');
    mode.vm.$emit('update:modelValue', 'compose'); await flushPromises();
    expect(wrapper.find('[aria-label="预构建镜像（选填）"]').exists()).toBe(false);
    await wrapper.get('input[aria-label="前端服务名（选填）"]').setValue('web');
    expect(wrapper.get('input[aria-label="静态前端目录（选填）"]').attributes('disabled')).toBeDefined();
    await wrapper.get('input[aria-label="Compose 文件路径"]').setValue('../outside.yml');
    await wrapper.get('form').trigger('submit');
    expect(saveDeployTarget).not.toHaveBeenCalled(); expect(wrapper.text()).toContain('请检查部署配置');
    await wrapper.get('input[aria-label="Compose 文件路径"]').setValue('deploy/compose.yaml');
    await wrapper.get('form').trigger('submit'); await flushPromises();
    expect(saveDeployTarget).toHaveBeenCalledWith(id, id, expect.objectContaining({
      mode: 'compose', config: expect.objectContaining({ imageRef: '', healthPath: '/ready', frontendService: 'web', composeFile: 'deploy/compose.yaml' }),
    }));
  });
  it('已有部署的目标锁定模式，预检展示可操作的中英文错误', async () => {
    vi.mocked(listDeployTargets).mockResolvedValue([{ ...target, mode: 'container' }]);
    vi.mocked(preflightDeployTarget).mockResolvedValue({ ok: false, errors: ['preflight_docker', 'preflight_nginx'] });
    const wrapper = await render();
    await button(wrapper, '编辑').trigger('click');
    expect(wrapper.getComponent(ElSelect).props('disabled')).toBe(true);
    await button(wrapper, '主机预检').trigger('click'); await flushPromises();
    expect(preflightDeployTarget).toHaveBeenCalledWith(id, id);
    expect(wrapper.text()).toContain('请安装并启动 Docker');
    expect(wrapper.text()).toContain('请检查 Nginx');
    useI18n().setLocale('en'); await flushPromises();
    expect(wrapper.text()).toContain('Install and start Docker');
    expect(wrapper.text()).toContain('Check Nginx');
    vi.mocked(preflightDeployTarget).mockResolvedValue({ ok: true, errors: [] });
    await button(wrapper, 'Check host').trigger('click'); await flushPromises();
    expect(wrapper.text()).toContain('Host checks passed.');
    expect(wrapper.text()).not.toContain('Check Nginx');
  });
  it('在历史记录中展示部署失败原因及恢复建议', async () => {
    const errors = ['deploy_health_failed', 'deploy_proxy_failed', 'deploy_environment_invalid', 'deploy_artifact_invalid'];
    vi.mocked(listDeployments).mockResolvedValue(errors.map((errorMessage, index) => ({
      ...job, id: job.id.slice(0, -1) + index, status: 'failed', retained: false, errorMessage,
    })));
    const wrapper = await render();
    const history = wrapper.get('table[aria-label="部署历史"]');
    for (const reason of ['健康检查失败', 'Nginx 切换失败', '部署环境变量不能', '请检查 Dockerfile']) expect(history.text()).toContain(reason);
    useI18n().setLocale('en'); await flushPromises();
    for (const reason of ['Health checks failed', 'Nginx switch failed', 'Deployment variables cannot', 'Check the Dockerfile']) expect(history.text()).toContain(reason);
  });
  it('通过单独的保留版本列表回滚至已不在最近 100 条任务中的发布', async () => {
    vi.mocked(listDeployments).mockResolvedValue([]);
    vi.mocked(listDeployReleases).mockResolvedValue([job]);
    const wrapper = await render();
    await button(wrapper, '保留版本 ···').trigger('click'); await flushPromises();
    expect(listDeployReleases).toHaveBeenCalledWith(id, id);
    expect(wrapper.get('table[aria-label="保留版本"]').text()).toContain(jobId);
    await wrapper.get('table button.confirm').trigger('click'); await flushPromises();
    expect(rollbackDeployment).toHaveBeenCalledWith(id, jobId);
  });
  it('只读成员可以创建容器日志会话，不能预检、回滚或删除', async () => {
    access.role = 'viewer';
    vi.mocked(listDeployTargets).mockResolvedValue([{ ...target, mode: 'compose', currentReleaseId: id }]);
    vi.mocked(listDeployReleases).mockResolvedValue([]);
    vi.mocked(createRuntimeSession).mockResolvedValue({ id: jobId, projectId: id, deployTargetId: id, domainId: null,
      status: 'pending', source: 'container', errorCode: null, createdAt: job.createdAt, expiresAt: job.updatedAt });
    const wrapper = await render();
    await button(wrapper, '版本与日志 ···').trigger('click'); await flushPromises();
    expect(wrapper.text()).toContain('暂无保留版本。');
    for (const action of ['主机预检', '删除', '回滚到此版本']) expect(wrapper.text()).not.toContain(action);
    await button(wrapper, '查看容器日志').trigger('click'); await flushPromises();
    expect(createRuntimeSession).toHaveBeenCalledWith(id, expect.objectContaining({ source: 'container', deployTargetId: id, lines: 200 }));
    expect(wrapper.get('pre').text()).toBe(jobId);
  });
});

describe('技术栈推荐和主机准备', () => {
  const build = BuildSchema.parse({
    id: jobId, projectId: id, number: 7, template: 'vue', sourceRef: 'deploy:source:' + id, status: 'succeeded',
    triggeredBy: id, queuedAt: job.createdAt, startedAt: null, finishedAt: job.createdAt, createdAt: job.createdAt,
    updatedAt: job.updatedAt, exitCode: 0, errorMessage: null, artifactKey: 'fixture', artifactSize: 100,
    artifactSha256: 'a'.repeat(64), logStorageKey: null, runnerInfo: null,
  });
  const plan = { mirror: 'none', planToken: jobId, distro: 'debian', requiresSudo: true,
    steps: [{ id: 'nginx_install', summary: '安装 Nginx', command: 'apt-get install -y nginx' }] } as const;
  const setup = HostSetupJobSchema.parse({ id: jobId, projectId: id, deployTargetId: id, status: 'pending',
    createdAt: job.createdAt, startedAt: null, finishedAt: null });

  it('显示推荐参数和预览，只用已分析的构建 ID 更新指定目标', async () => {
    vi.mocked(listBuilds).mockResolvedValue([{ ...build, id, number: 8, status: 'failed' }, build]);
    vi.mocked(analyzeDeploySource).mockResolvedValue(DeployAnalysisSchema.parse({
      detection: { frameworks: ['go'], packageManager: 'none', mode: 'container', confidence: .95, services: [],
        reasons: ['manifest_go_mod'], files: { dockerfile: null, compose: null, staticDir: null } },
      preview: { mode: 'container', config: { containerPort: 8080, healthPath: '/ready' },
        files: [{ path: 'Dockerfile', existing: false, content: 'FROM golang:1.24' }] },
    }));
    vi.mocked(applyDeployRecommendation).mockResolvedValue(target);
    const wrapper = await render();
    await button(wrapper, '识别技术栈').trigger('click'); await flushPromises();
    expect(analyzeDeploySource).toHaveBeenCalledWith(id, jobId);
    for (const text of ['发现 go.mod', '95%', '单容器', '8080', '/ready', 'FROM golang:1.24']) expect(wrapper.text()).toContain(text);
    expect(button(wrapper, '应用推荐配置').attributes('disabled')).toBeDefined();
    wrapper.findAllComponents(ElSelect).at(-1)!.vm.$emit('update:modelValue', id); await flushPromises();
    await button(wrapper, '应用推荐配置').trigger('click'); await flushPromises();
    expect(applyDeployRecommendation).toHaveBeenCalledWith(id, id, jobId);
    expect(wrapper.text()).toContain('已更新「站点主机」');
    useI18n().setLocale('en'); await flushPromises();
    expect(wrapper.text()).toContain('Found go.mod');
    expect(wrapper.find('select').exists()).toBe(false);
    for (const reason of StackReasonSchema.options) {
      const key = 'stack.reason.' + reason;
      expect(translate('zh-CN', key)).not.toBe(key);
      expect(translate('en', key)).not.toBe(translate('zh-CN', key));
    }
  });
  it('空列表、限流和只读权限均有明确状态', async () => {
    const wrapper = await render();
    expect(wrapper.text()).toContain('暂无可识别的 Web 制品');
    vi.mocked(listBuilds).mockRejectedValueOnce(new ProjectApiError('rate_limited', 429));
    await button(wrapper, '刷新构建').trigger('click'); await flushPromises();
    expect(wrapper.text()).toContain('请求过于频繁');
    wrapper.unmount(); access.role = 'viewer';
    const viewer = await render();
    for (const text of ['识别技术栈', '一键准备环境']) expect(viewer.text()).not.toContain(text);
  });
  it('端口被占用时提示共存，支持键盘查看、复制失败后重试及重新预览', async () => {
    const snippet = 'location / {\n    proxy_pass http://127.0.0.1:18090;\n}\n';
    const coexistence = { port80InUse: true, port80Owner: 'baota', nginxKind: 'baota' as const,
      suggestedProxyListen: '127.0.0.1:18090', reverseProxySnippet: snippet };
    vi.mocked(planHostSetup).mockResolvedValueOnce({ ...plan, steps: [...plan.steps], coexistence })
      .mockResolvedValueOnce({ ...plan, steps: [...plan.steps], coexistence: { ...coexistence, port80InUse: false } });
    const wrapper = await render();
    await button(wrapper, '一键准备环境').trigger('click');
    await button(wrapper, '预览安装计划').trigger('click'); await flushPromises();
    const banner = wrapper.get('.setup-coexistence');
    expect(banner.text()).toContain('宝塔 Nginx 正在使用 80 端口');
    expect(banner.get('code').text()).toBe('127.0.0.1:18090');
    const pre = banner.get('pre.setup-command');
    expect(pre.attributes('tabindex')).toBe('0');
    expect(pre.element.textContent).toBe(snippet);
    const writeText = vi.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValueOnce(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      await button(wrapper, '复制配置').trigger('click'); await flushPromises();
      expect(banner.get('[role="alert"]').text()).toContain('手动');
      await button(wrapper, '复制配置').trigger('click'); await flushPromises();
      expect(writeText).toHaveBeenLastCalledWith(snippet);
      expect(banner.text()).toContain('已复制');
      expect(banner.find('[role="alert"]').exists()).toBe(false);
    } finally { vi.unstubAllGlobals(); }
    useI18n().setLocale('en'); await flushPromises();
    expect(banner.text()).toContain('Port 80 is in use by BaoTa Nginx');
    expect(banner.text()).toContain('Copied');
    await button(wrapper, 'Preview setup plan').trigger('click'); await flushPromises();
    expect(wrapper.find('.setup-coexistence').exists()).toBe(false);
    expect(executeHostSetup).not.toHaveBeenCalled();
  });
  it('安装计划默认折叠命令，每个步骤独立展开和收起', async () => {
    vi.mocked(planHostSetup).mockResolvedValue({ ...plan, steps: [...plan.steps,
      { id: 'docker_install', summary: '安装 Docker', command: 'apt-get install -y docker.io' }] });
    // 挂到文档后，jsdom 才会在 v-show 变化时刷新可见性。
    const wrapper = await render('', document.body);
    await button(wrapper, '一键准备环境').trigger('click');
    await button(wrapper, '预览安装计划').trigger('click'); await flushPromises();
    const steps = wrapper.findAll('.setup-step');
    expect(steps).toHaveLength(2);
    for (const step of steps) {
      expect(step.get('button').attributes('aria-expanded')).toBe('false');
      expect(step.get('button').attributes('aria-controls')).toBe(step.get('.setup-body').attributes('id'));
      expect(step.get('pre').isVisible()).toBe(false);
    }
    const toggle = button(wrapper, '安装 Nginx');
    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(steps[0]!.get('pre').isVisible()).toBe(true);
    expect(steps[1]!.get('pre').isVisible()).toBe(false);
    await toggle.trigger('click');
    expect(steps[0]!.get('pre').isVisible()).toBe(false);
    expect(executeHostSetup).not.toHaveBeenCalled();
  });
  it('展开的安装命令使用可横向滚动的命令块，并保留键盘焦点', async () => {
    vi.mocked(planHostSetup).mockResolvedValue(plan);
    const wrapper = await render('', document.body);
    await button(wrapper, '一键准备环境').trigger('click');
    await button(wrapper, '预览安装计划').trigger('click'); await flushPromises();
    const step = wrapper.findAll('.setup-step')[0]!;
    await step.get('button').trigger('click');
    const pre = step.get('pre');
    expect(pre.classes()).toContain('setup-command');
    expect(pre.attributes('tabindex')).toBe('0');
    // 折叠动画依赖的 overflow: hidden 只保留在外层 setup-clip 上。
    expect(step.get('.setup-clip').element.contains(pre.element)).toBe(true);
    expect(pre.element.parentElement?.classList.contains('setup-clip')).toBe(true);
  });
  it('更换镜像后必须重新预览和确认，按签发计划执行并补齐日志、重新预检', async () => {
    vi.mocked(planHostSetup).mockImplementation(async (_, __, mirror) => ({ ...plan, mirror, steps: [...plan.steps] }));
    vi.mocked(executeHostSetup).mockResolvedValue(setup);
    vi.mocked(getHostSetupJob).mockResolvedValue({ ...setup, status: 'succeeded' });
    vi.mocked(listHostSetupLogs).mockResolvedValue([{ jobId, seq: 1, stream: 'system', ts: job.createdAt, content: 'setup-ok' }]);
    vi.mocked(preflightDeployTarget).mockResolvedValue({ ok: true, errors: [] });
    const wrapper = await render();
    await button(wrapper, '一键准备环境').trigger('click');
    expect(wrapper.text()).not.toContain('确认执行');
    await button(wrapper, '预览安装计划').trigger('click'); await flushPromises();
    expect(planHostSetup).toHaveBeenCalledWith(id, id, 'none');
    expect(wrapper.text()).toContain(plan.steps[0].command);
    expect(button(wrapper, '确认执行').attributes('disabled')).toBeDefined();
    expect(executeHostSetup).not.toHaveBeenCalled();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    wrapper.getComponent(ElSelect).vm.$emit('update:modelValue', 'aliyun'); await flushPromises();
    expect(wrapper.text()).not.toContain('确认执行');
    await button(wrapper, '预览安装计划').trigger('click'); await flushPromises();
    expect(button(wrapper, '确认执行').attributes('disabled')).toBeDefined();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await button(wrapper, '确认执行').trigger('click'); await flushPromises();
    expect(executeHostSetup).toHaveBeenCalledWith(id, id, 'aliyun', jobId);
    expect(listHostSetupLogs).toHaveBeenCalledWith(id, jobId, 0);
    expect(wrapper.get('[role="log"]').text()).toBe('setup-ok');
    expect(wrapper.text()).toContain('环境准备完成');
    expect(preflightDeployTarget).toHaveBeenCalledWith(id, id);
    expect(wrapper.find('select').exists()).toBe(false);
  });
  it('读取任务失败时可重新连接，失败结果给出处理建议且不会误报预检成功', async () => {
    vi.mocked(planHostSetup).mockResolvedValue({ ...plan, steps: [...plan.steps] });
    vi.mocked(executeHostSetup).mockResolvedValue(setup);
    vi.mocked(getHostSetupJob).mockRejectedValueOnce(new ProjectApiError('timeout', 503))
      .mockResolvedValue({ ...setup, status: 'failed', errorCode: 'host_setup_sudo_required' });
    vi.mocked(listHostSetupLogs).mockResolvedValue([]);
    const wrapper = await render();
    await button(wrapper, '一键准备环境').trigger('click');
    await button(wrapper, '预览安装计划').trigger('click'); await flushPromises();
    await wrapper.get('input[type="checkbox"]').setValue(true);
    await button(wrapper, '确认执行').trigger('click'); await flushPromises();
    expect(wrapper.text()).toContain('暂时无法读取准备进度');
    await button(wrapper, '重新连接').trigger('click'); await flushPromises();
    expect(wrapper.text()).toContain('环境准备失败');
    expect(wrapper.text()).toContain('请为部署账号临时授权免密 sudo');
    expect(preflightDeployTarget).not.toHaveBeenCalled();
    expect(executeHostSetup).toHaveBeenCalledOnce();
  });
  it('滚动时才显示固定操作列分隔', async () => {
    const wrapper = await render();
    const scroll = wrapper.get('.deploy-table-scroll');
    expect(scroll.classes()).not.toContain('is-scrolled');
    scroll.element.scrollLeft = 42; await scroll.trigger('scroll');
    expect(scroll.classes()).toContain('is-scrolled');
    scroll.element.scrollLeft = 0; await scroll.trigger('scroll');
    expect(scroll.classes()).not.toContain('is-scrolled');
  });
});
