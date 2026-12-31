// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { DeploymentSchema } from '@forgekit/contracts';
import DeployLogViewer from '../src/components/deploys/DeployLogViewer.vue';
import { useI18n } from '../src/i18n/useI18n';

const id = '11111111-1111-4111-8111-111111111111';
const ts = '2026-11-20T00:00:00Z';
class FakeStream extends EventTarget {
  static latest: FakeStream;
  constructor(readonly url: string) { super(); FakeStream.latest = this; }
  close = vi.fn();
  emit(name: string, data: unknown, lastEventId = '') {
    this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data), lastEventId }));
  }
  log(seq: number, stream: string, content: string) {
    this.emit('log', { seq, stream, content, ts }, String(seq));
  }
}
afterEach(() => { useI18n().setLocale('zh-CN'); vi.unstubAllGlobals(); });

it('本机无需票据，向上滚动暂停跟随，恢复时跳至最新输出，系统进度与失败提示可切换语言', async () => {
  vi.stubGlobal('EventSource', FakeStream);
  const wrapper = mount(DeployLogViewer, { props: { projectId: id, deploymentId: id } });
  try {
    const source = FakeStream.latest;
    expect(source.url).not.toContain('ticket=');
    const region = wrapper.get('.build-log-container');
    const box = region.element;
    Object.defineProperties(box, { scrollHeight: { value: 800 }, clientHeight: { value: 200 } });
    source.log(1, 'system', '[build] 依赖安装与镜像构建，时限 1800 秒。\n');
    source.log(2, 'stdout', '<script>unsafe</script>\n');
    await flushPromises();
    expect(box.scrollTop).toBe(800);
    expect(wrapper.find('script').exists()).toBe(false);
    expect(region.text()).toContain('<script>unsafe</script>');
    box.scrollTop = 100;
    await region.trigger('scroll');
    const heartbeat = '[build] 依赖安装与镜像构建仍在进行，已用 20 秒。\n';
    source.log(3, 'system', heartbeat);
    source.log(4, 'stderr', heartbeat);
    await flushPromises();
    expect(region.text()).toContain('已用 20 秒');
    expect(box.scrollTop).toBe(100);
    const follow = wrapper.get<HTMLInputElement>('input[type="checkbox"]');
    expect(follow.element.checked).toBe(false);
    await follow.setValue(true);
    expect(box.scrollTop).toBe(800);
    source.log(5, 'system', '[build] 依赖安装与镜像构建超时（1800 秒）。请在部署目标中增加时限、检查网络或启用国内镜像。\n');
    const deployment = DeploymentSchema.parse({ id, projectId: id, buildId: id, deployTargetId: id, environmentId: id,
      status: 'failed', errorMessage: 'deploy_build_timeout', startedAt: ts, finishedAt: ts, createdAt: ts, updatedAt: ts });
    source.emit('status', { deployment });
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain('调高目标的构建时限');
    useI18n().setLocale('en');
    await flushPromises();
    expect(region.text()).toContain('Limit 1800s');
    expect(region.text()).toContain('Still running after 20s');
    expect(region.text()).toContain('Timed out after 1800s');
    expect(wrapper.get('.build-log-stderr').text()).toBe(heartbeat.trim());
    expect(wrapper.get('[role="alert"]').text()).toContain('increase the build timeout');
  } finally { wrapper.unmount(); }
});
