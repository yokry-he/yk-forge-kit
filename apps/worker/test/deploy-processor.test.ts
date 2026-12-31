import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { BuildRepository, DeployRepository, DeploymentRow, DeployTargetRow } from '@forgekit/db';
import { DeployProcessor } from '../src/deploy-processor';
import { SshDeployError } from '../src/ssh-command';
import type { StaticDeployer } from '../src/ssh-deployer';
const now = new Date(), id = randomUUID();
const row: DeploymentRow = { mode: 'static', config: null, deadlineAt: null, id, projectId: id, buildId: id, deployTargetId: id, environmentId: id, action: 'deploy', releaseId: id,
  status: 'pending', rollbackOf: null, triggeredBy: id, retained: false, errorMessage: null, startedAt: null, finishedAt: null, createdAt: now, updatedAt: now };
function fixture() {
  const jobs = { get: vi.fn().mockResolvedValue(row), target: vi.fn().mockResolvedValue({ id, projectId: id, proxyListen: null } satisfies Partial<DeployTargetRow>),
    retained: vi.fn().mockResolvedValue([]), transition: vi.fn().mockResolvedValue(undefined) } satisfies Pick<DeployRepository, 'get' | 'target' | 'retained' | 'transition'>;
  const builds = { get: vi.fn().mockResolvedValue({ projectId: id, status: 'succeeded', artifactKey: 'artifact', artifactSha256: 'a'.repeat(64) }) } satisfies Pick<BuildRepository, 'get'>;
  const logs = { append: vi.fn().mockResolvedValue(undefined) };
  const deployer: StaticDeployer = { run: vi.fn().mockResolvedValue([id]) };
  return { jobs, builds, logs, deployer, processor: new DeployProcessor(jobs, builds, logs, deployer) };
}
describe('deploy job orchestration', () => {
  it('executes a pending job once and persists final logs before committing success', async () => {
    const { processor, jobs, logs, deployer } = fixture();
    await processor.process({ deploymentId: id }, id);
    expect(jobs.transition.mock.calls).toEqual([[id, 'pending', 'running'], [id, 'running', 'succeeded', null, [id]]]);
    expect(logs.append.mock.invocationCallOrder.at(-1)).toBeLessThan(jobs.transition.mock.invocationCallOrder.at(-1)!);
    expect(deployer.run).toHaveBeenCalledOnce();
  });
  it('never reruns an ambiguous running or terminal record and rejects mismatched queue ids', async () => {
    const { processor, jobs, deployer } = fixture();
    for (const status of ['running', 'succeeded', 'failed', 'rolled_back'] as const) {
      jobs.get.mockResolvedValue({ ...row, status }); await processor.process({ deploymentId: id }, id);
    }
    expect(deployer.run).not.toHaveBeenCalled();
    await expect(processor.process({ deploymentId: id }, randomUUID())).rejects.toThrow('deploy_job_id_invalid');
  });
  it.each(['final log', 'success transition'])('can restore A after B switches but its %s fails', async failure => {
    const { processor, jobs, logs, deployer } = fixture();
    const releaseA = randomUUID();
    const sqlTarget = { id, projectId: id, proxyListen: null, currentReleaseId: releaseA };
    let remoteRelease = releaseA;
    jobs.target.mockResolvedValue(sqlTarget);
    jobs.retained.mockResolvedValue([{ ...row, id: releaseA, releaseId: releaseA, status: 'succeeded', retained: true }]);
    vi.mocked(deployer.run).mockImplementation(async job => {
      remoteRelease = job.releaseId!; return [id, releaseA];
    });
    if (failure === 'final log') logs.append.mockRejectedValueOnce(new Error('log_write_failed'));
    else jobs.transition.mockImplementation(async (_id, _from, to) => {
      if (to === 'succeeded') throw new Error('database_write_failed');
    });
    await processor.process({ deploymentId: id }, id);
    expect(remoteRelease).toBe(id);
    expect(sqlTarget.currentReleaseId).toBe(releaseA);
    expect(jobs.transition).toHaveBeenLastCalledWith(id, 'running', 'failed', 'deploy_execution_failed');
    // The recovery request uses retained A even though SQL already reports A.
    const recoveryId = randomUUID();
    jobs.get.mockResolvedValue({ ...row, id: recoveryId, action: 'rollback', rollbackOf: releaseA, releaseId: releaseA });
    await processor.process({ deploymentId: recoveryId }, recoveryId);
    expect(remoteRelease).toBe(releaseA);
    expect(jobs.transition).toHaveBeenLastCalledWith(recoveryId, 'running', 'rolled_back', null, [id, releaseA]);
  });
  it('records pinning failure without exposing arbitrary exception text', async () => {
    for (const exception of [new SshDeployError('ssh_host_key_mismatch'), new Error('PRIVATE KEY raw-key passphrase=secret')]) {
      const { processor, jobs, logs, deployer } = fixture();
      vi.mocked(deployer.run).mockRejectedValue(exception); await processor.process({ deploymentId: id }, id);
      const code = exception instanceof SshDeployError ? 'ssh_host_key_mismatch' : 'deploy_execution_failed';
      expect(jobs.transition).toHaveBeenLastCalledWith(id, 'running', 'failed', code);
      const serialized = JSON.stringify(logs.append.mock.calls);
      expect(serialized).toContain(code); expect(serialized).not.toContain('raw-key'); expect(serialized).not.toContain('passphrase');
    }
  });
  it('marks rollback operations separately and rejects unavailable builds before connecting', async () => {
    const { processor, jobs, builds, deployer } = fixture();
    jobs.get.mockResolvedValue({ ...row, action: 'rollback', rollbackOf: id }); await processor.process({ deploymentId: id }, id);
    expect(jobs.transition).toHaveBeenLastCalledWith(id, 'running', 'rolled_back', null, [id]);
    vi.mocked(deployer.run).mockClear(); builds.get.mockResolvedValue(null);
    await processor.process({ deploymentId: id }, id); expect(deployer.run).not.toHaveBeenCalled();
    expect(jobs.transition).toHaveBeenLastCalledWith(id, 'running', 'failed', 'deploy_execution_failed');
  });
});

describe('B14 deployment log boundary', () => {
  it('redacts injected secret values before repository persistence (SSE replays these chunks)', async () => {
    const { jobs, builds, logs, deployer } = fixture();
    const secret = 'b14-deploy-output-secret';
    vi.mocked(deployer.run).mockImplementation(async (_job, _target, _artifact, _retained, log, _signal, variables) => {
      expect(variables).toEqual({ TOKEN: secret });
      await log('stdout: ' + secret + '\nstderr: ' + secret + '\n'); return [id];
    });
    const processor = new DeployProcessor(jobs, builds, logs, deployer, async (projectId, environmentId) => {
      expect(projectId).toBe(id); expect(environmentId).toBe(row.environmentId); return { values: { TOKEN: secret }, secrets: [secret] };
    });
    await processor.process({ deploymentId: id }, id);
    expect(JSON.stringify(logs.append.mock.calls)).not.toContain(secret);
    expect(JSON.stringify(logs.append.mock.calls)).toContain('[REDACTED]');
  });
});

describe('动态部署时限', () => {
  it.each(['build', 'pull', 'health', 'start', 'upload'])('按 %s 阶段使用同一预算，保留错误码和操作建议', async phase => {
    const { jobs, processor, logs, deployer } = fixture();
    const code = 'deploy_' + phase + '_timeout';
    jobs.get.mockResolvedValue({ ...row, mode: 'compose' });
    jobs.target.mockResolvedValue({ id, projectId: id, timeouts: { [phase]: 88 }, mirrors: { preset: 'china' } });
    vi.mocked(deployer.run).mockRejectedValue(new SshDeployError(code));
    await processor.process({ deploymentId: id }, id);
    const times = vi.mocked(deployer.run).mock.calls[0]![8]!;
    expect(times).toMatchObject({ [phase]: 88 });
    const expected = (Object.values(times).reduce((a, b) => a + b, 0) + 360) * 1000;
    expect(jobs.transition).toHaveBeenNthCalledWith(1, id, 'pending', 'running', null, undefined, expected);
    expect(jobs.transition).toHaveBeenLastCalledWith(id, 'running', 'failed', code);
    const output = JSON.stringify(logs.append.mock.calls);
    expect(output).toContain('超时（88 秒）');
    expect(output).toContain('部署目标');
    if (phase === 'build' || phase === 'pull') expect(output).toContain('更换或关闭镜像源');
  });
  it('冷构建超过旧恢复时限时仍可继续，环境默认值与目标覆盖逐项合并', async () => {
    vi.useFakeTimers();
    try {
      vi.stubEnv('DEPLOY_BUILD_TIMEOUT_SECONDS', '3600');
      vi.stubEnv('DEPLOY_PULL_TIMEOUT_SECONDS', '180');
      const { jobs, processor, deployer } = fixture();
      jobs.get.mockResolvedValue({ ...row, mode: 'compose' });
      jobs.target.mockResolvedValue({ id, projectId: id, timeouts: { pull: 77 } });
      vi.mocked(deployer.run).mockImplementation(async (_job, _target, _artifact, _retained, _log, signal, _values, _domains, timeouts) => {
        expect(timeouts).toMatchObject({ build: 3600, pull: 77 });
        await vi.advanceTimersByTimeAsync(391000);
        expect(signal.aborted).toBe(false);
        return [id];
      });
      await processor.process({ deploymentId: id }, id);
      expect(jobs.transition).toHaveBeenLastCalledWith(id, 'running', 'succeeded', null, [id]);
    } finally { vi.unstubAllEnvs(); vi.useRealTimers(); }
  });
  it('数据库出现无效设置时不会连接主机', async () => {
    for (const invalid of [{ timeouts: { build: 99999 } }, { mirrors: { preset: 'custom', urls: { npm: 'https://x;ls' } } }]) {
      const { jobs, processor, deployer } = fixture();
      jobs.get.mockResolvedValue({ ...row, mode: 'container' });
      jobs.target.mockResolvedValue({ id, projectId: id, ...invalid });
      await processor.process({ deploymentId: id }, id);
      expect(deployer.run).not.toHaveBeenCalled();
      expect(jobs.transition).toHaveBeenLastCalledWith(id, 'running', 'failed', 'deploy_settings_invalid');
    }
  });
});
