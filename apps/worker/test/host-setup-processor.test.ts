import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { HostSetupConflictError } from '@forgekit/db';
import { hostSetupPlanHash, planHostSetup } from '@forgekit/stack-detect';
import { HostSetupProcessor } from '../src/host-setup-processor';

function fixture() {
  const jobId = randomUUID(), projectId = randomUUID(), targetId = randomUUID();
  const updatedAt = new Date();
  const plan = planHostSetup({ distro: 'debian', codename: 'bookworm' });
  const payload = { jobId, mirror: 'none', planHash: hostSetupPlanHash(plan) };
  const get = vi.fn().mockResolvedValue({ projectId, deployTargetId: targetId, status: 'pending' });
  const target = vi.fn().mockResolvedValue({ id: targetId, projectId, updatedAt, mode: 'static', proxyListen: null });
  const transition = vi.fn(), append = vi.fn(), execute = vi.fn();
  const preflight = vi.fn().mockResolvedValue({ ok: true, errors: [] });
  const host = { plan: vi.fn().mockResolvedValue(plan), execute };
  const worker = new HostSetupProcessor({ get, transition }, { target }, { append }, host, { preflight });
  return { worker, host, get, payload, jobId, append, transition, preflight,
    probe: { projectId, targetId, mirror: 'none', targetVersion: updatedAt.toISOString() } };
}

describe('环境准备与执行隔离', () => {
  it('只读计划不创建任务，执行后以完整 Compose 模式检查新连接', async () => {
    const f = fixture();
    await expect(f.worker.plan(f.probe)).resolves.toMatchObject({ distro: 'debian' });
    expect(f.host.execute).not.toHaveBeenCalled();
    expect(f.transition).not.toHaveBeenCalled();
    await f.worker.process(f.payload, f.jobId);
    expect(f.host.execute).toHaveBeenCalledOnce();
    expect(f.preflight).toHaveBeenCalledWith(expect.objectContaining({ mode: 'compose' }), expect.any(AbortSignal));
    expect(f.transition).toHaveBeenLastCalledWith(f.jobId, 'running', 'succeeded', 'debian');
  });
  it('拒绝旧目标版本、计划变化、重复消费和队列内任意命令', async () => {
    const f = fixture();
    await expect(f.worker.plan({ ...f.probe, targetVersion: new Date(0).toISOString() })).rejects.toThrow('host_setup_target_changed');
    await expect(f.worker.process({ ...f.payload, command: 'pwd' }, f.jobId)).rejects.toThrow();
    await f.worker.process({ ...f.payload, planHash: '0'.repeat(64) }, f.jobId);
    expect(f.transition).toHaveBeenLastCalledWith(f.jobId, 'running', 'failed', 'debian', 'host_setup_plan_changed');
    f.transition.mockRejectedValueOnce(new HostSetupConflictError());
    await f.worker.process(f.payload, f.jobId);
    f.get.mockResolvedValueOnce({ status: 'running' });
    await f.worker.process(f.payload, f.jobId);
    expect(f.host.execute).not.toHaveBeenCalled();
  });
  it('预检失败保留错误码，执行异常只报告固定信息', async () => {
    const f = fixture();
    f.preflight.mockResolvedValueOnce({ ok: false, errors: ['preflight_docker'] });
    await f.worker.process(f.payload, f.jobId);
    expect(f.transition).toHaveBeenLastCalledWith(f.jobId, 'running', 'failed', 'debian', 'preflight_docker');
    f.host.execute.mockRejectedValueOnce(new Error('private-remote-value'));
    await f.worker.process(f.payload, f.jobId);
    expect(JSON.stringify(f.append.mock.calls)).not.toContain('private-remote-value');
    expect(f.transition).toHaveBeenLastCalledWith(f.jobId, 'running', 'failed', 'debian', 'host_setup_step_failed');
  });
});
