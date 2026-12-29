// @vitest-environment jsdom
import { computed, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { DeployTargetSchema, DeploymentSchema } from '@forgekit/contracts';
import { ElSelect } from 'element-plus';
import { useI18n } from '../src/i18n/useI18n';
import { createRuntimeSession } from '../src/api/runtime-logs';
import DeploymentsPage from '../src/views/DeploymentsPage.vue';
import { listDeployTargets, listDeployments, saveDeployTarget, rollbackDeployment, preflightDeployTarget, listDeployReleases } from '../src/api/deploys';
import { ProjectApiError } from '../src/api/projects';
vi.mock('../src/api/deploys', async importOriginal => ({ ...await importOriginal<typeof import('../src/api/deploys')>(),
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
const target = DeployTargetSchema.parse({ id, projectId: id, kind: 'ssh', name: '站点主机', host: 'example.com', port: 22, username: 'deploy',
  hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site', retention: 2, createdBy: id, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' });
const job = DeploymentSchema.parse({ id: jobId, projectId: id, buildId: id, environmentId: id, deployTargetId: id, status: 'succeeded',
  action: 'deploy', releaseId: jobId, retained: true, startedAt: null, finishedAt: null, createdAt: '2026-11-20T00:00:00Z', updatedAt: '2026-11-20T00:00:00Z' });
async function render(selected = '') {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/projects/:slug/deployments/:deploymentId?', name: 'project-deployments', component: DeploymentsPage },
    { path: '/projects/:slug', name: 'project-detail', component: { template: '<div />' } },
    { path: '/projects/:slug/builds', name: 'project-builds', component: { template: '<div />' } },
    { path: '/projects/:slug/domains/:operationId?', name: 'project-domains', component: { template: '<div />' } },
  ] });
  await router.push('/projects/site/deployments' + selected); await router.isReady();
  const wrapper = mount(DeploymentsPage, { global: { plugins: [router], stubs: { ElPopconfirm: { template: '<span><slot name="reference" /><button class="confirm" @click="$emit(\'confirm\')">确认操作</button></span>' } } } });
  await flushPromises(); return wrapper;
}
function button(wrapper: Awaited<ReturnType<typeof render>>, text: string) { return wrapper.findAll('button').find(button => button.text() === text)!; }
beforeEach(() => {
  vi.clearAllMocks(); useI18n().setLocale('zh-CN'); access.role = 'editor'; vi.mocked(listDeployTargets).mockResolvedValue([target]); vi.mocked(listDeployments).mockResolvedValue([job]);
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
