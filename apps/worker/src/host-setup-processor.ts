import { hostSetupPlanHash } from '@forgekit/stack-detect';
import type { SshDeployer } from './ssh-deployer';
import { HostSetupPlanJobSchema, HostSetupJobPayloadSchema } from '@forgekit/contracts';
import { DeployRepository, HostSetupConflictError, HostSetupLogRepository, HostSetupRepository } from '@forgekit/db';
import { redactBuildLog } from './build-logs';
import { hostSetupErrorCode, type HostSetupHost } from './host-setup-ssh';

/** 主机一键准备环境：探测发行版 → 规划幂等命令 → 逐步骤流式执行并持久化进度日志。 */
export class HostSetupProcessor {
  private stopping = false;
  private readonly active = new Set<AbortController>();
  constructor(
    private readonly jobs: Pick<HostSetupRepository, 'get' | 'transition'>,
    private readonly targets: Pick<DeployRepository, 'target'>,
    private readonly logs: Pick<HostSetupLogRepository, 'append'>,
    private readonly host: HostSetupHost,
    private readonly deployer: Pick<SshDeployer, 'preflight'>,
  ) {}
  shutdown() { this.stopping = true; for (const controller of this.active) controller.abort(); }

  async plan(payload: unknown) {
    const { projectId, targetId, targetVersion, mirror } = HostSetupPlanJobSchema.parse(payload);
    const target = await this.targets.target(projectId, targetId);
    if (!target || target.disabledAt || this.stopping || target.updatedAt.toISOString() !== targetVersion) {
      throw new Error('host_setup_target_changed');
    }
    const controller = new AbortController();
    this.active.add(controller);
    const timer = setTimeout(() => controller.abort(), 25000);
    try { return await this.host.plan(target, mirror, controller.signal); }
    catch (error) { throw new Error(hostSetupErrorCode(error)); }
    finally { clearTimeout(timer); this.active.delete(controller); }
  }

  async process(payload: unknown, jobId: string | undefined) {
    if (this.stopping) throw new Error('host_setup_worker_stopping');
    const { jobId: id, mirror, planHash } = HostSetupJobPayloadSchema.parse(payload);
    if (id !== jobId) throw new Error('host_setup_job_id_invalid');
    const job = await this.jobs.get(id);
    if (!job || job.status !== 'pending') return;
    try { await this.jobs.transition(id, 'pending', 'running'); }
    catch (error) { if (error instanceof HostSetupConflictError) return; throw error; }
    const controller = new AbortController(); this.active.add(controller);
    const timer = setTimeout(() => controller.abort(), 600000);
    if (this.stopping) controller.abort();
    let distro: string | undefined;
    let bytes = 0;
    const log = async (content: string) => {
      content = redactBuildLog(content, []);
      bytes += Buffer.byteLength(content);
      if (bytes > 65536) throw new Error('host_setup_log_limit');
      await this.logs.append({ jobId: id, stream: 'system', content });
    };
    try {
      const target = await this.targets.target(job.projectId, job.deployTargetId);
      if (!target || target.disabledAt) throw new Error('deploy_target_incomplete');
      controller.signal.throwIfAborted();
      const plan = await this.host.plan(target, mirror, controller.signal);
      distro = plan.distro;
      if (hostSetupPlanHash(plan) !== planHash || plan.distro === 'unknown' || !plan.steps.length) {
        await log('主机或安装计划发生变化，请重新查看并确认。\n');
        await this.jobs.transition(id, 'running', 'failed', plan.distro, 'host_setup_plan_changed');
        return;
      }
      await log(`已识别发行版：${plan.distro}。共 ${plan.steps.length} 个步骤，开始执行。\n`);
      await this.host.execute(target, plan, log, controller.signal);
      controller.signal.throwIfAborted();
      // 新连接才能获得 docker 组权限。即使目标暂为静态也要检查全部三项组件。
      const check = await this.deployer.preflight({ ...target, mode: 'compose' }, controller.signal);
      controller.signal.throwIfAborted();
      if (!check.ok) {
        await log(`准备后预检失败：${check.errors.join(', ')}。\n`);
        await this.jobs.transition(id, 'running', 'failed', plan.distro, check.errors[0]);
        return;
      }
      await log('主机环境准备完成，Docker、Compose 与 Nginx 预检通过。\n');
      await this.jobs.transition(id, 'running', 'succeeded', plan.distro);
    } catch (error) {
      const code = controller.signal.aborted ? 'host_setup_timeout_or_shutdown' : hostSetupErrorCode(error);
      try { await log(`主机环境准备失败：${code}。请核对 sudo 权限、系统源与网络后重试。\n`); }
      finally { await this.jobs.transition(id, 'running', 'failed', distro, code); }
    } finally { clearTimeout(timer); this.active.delete(controller); }
  }
}
