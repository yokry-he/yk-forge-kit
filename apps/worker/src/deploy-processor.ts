import { containerErrors } from './container-release';
import { jobBudgetMs, phaseNames, remoteSeconds } from './deploy-execution';
import type { DeployLog } from './deploy-output';
import { deployExecutionFields, resolveDeployTimeouts, type DeployTimeouts, type DeployPhase, DeployJobPayloadSchema, PreflightErrorSchema, PreflightJobSchema, type DeployPreflight } from '@forgekit/contracts';
import { BuildRepository, DeployConflictError, DeployLogRepository, DeployRepository, type ResolvedVariables } from '@forgekit/db';
import { SshDeployError } from './ssh-command';
import { redactBuildLog } from './build-logs';
import type { Deployer } from './ssh-deployer';

export function deployErrorCode(error: unknown): string {
  const codes = [...containerErrors, ...PreflightErrorSchema.options, 'ssh_host_key_mismatch', 'ssh_auth_failed', 'ssh_command_failed', 'ssh_process_unavailable',
    'ssh_output_limit', 'deploy_timeout_or_shutdown', 'deploy_target_incomplete', 'release_not_retained',
    'artifact_entry_limit', 'artifact_size_limit', 'artifact_integrity_failed', 'deploy_remote_result_invalid', 'deploy_local_command_failed'];
  return error instanceof SshDeployError && codes.includes(error.message) ? error.message : 'deploy_execution_failed';
}
export class DeployProcessor {
  private stopping = false;
  private readonly active = new Set<AbortController>();
  constructor(private readonly jobs: Pick<DeployRepository, 'get' | 'target' | 'transition' | 'retained'> & Partial<Pick<DeployRepository, 'boundNames'>>,
    private readonly builds: Pick<BuildRepository, 'get'>, private readonly logs: Pick<DeployLogRepository, 'append'>,
    private readonly deployer: Deployer,
    private readonly variables: (projectId: string, environmentId: string) => Promise<ResolvedVariables> = async () => ({ values: {}, secrets: [] }),
    private readonly defaults: DeployTimeouts = resolveDeployTimeouts(null, process.env)) {}
  shutdown() { this.stopping = true; for (const controller of this.active) controller.abort(); }
  async preflight(payload: unknown): Promise<DeployPreflight> {
    const { projectId, targetId } = PreflightJobSchema.parse(payload);
    const controller = new AbortController();
    this.active.add(controller);
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const target = await this.jobs.target(projectId, targetId);
      if (!target || target.disabledAt || this.stopping || !this.deployer.preflight) return { ok: false, errors: ['ssh_command_failed'] };
      return await this.deployer.preflight(target, controller.signal);
    } finally { clearTimeout(timer); this.active.delete(controller); }
  }
  async process(payload: unknown, jobId: string | undefined) {
    if (this.stopping) throw new Error('deploy_worker_stopping');
    const { deploymentId } = DeployJobPayloadSchema.parse(payload);
    if (deploymentId !== jobId) throw new Error('deploy_job_id_invalid');
    const job = await this.jobs.get(deploymentId);
    if (!job || !['pending', 'running'].includes(job.status)) return;
    // A redelivered running record is ambiguous. Recovery waits beyond the remote execution deadline.
    if (job.status === 'running') return;
    // pending 期间目标禁止编辑。把这次解析出的预算与 running 状态一起落库，
    // 恢复时即使 Worker 更换了环境变量，也不能提前判定任务丢失。
    const target = await this.jobs.target(job.projectId, job.deployTargetId);
    const dynamic = !!job.mode && job.mode !== 'static';
    const parsed = deployExecutionFields.timeouts.safeParse(target?.timeouts);
    const timeouts = { ...this.defaults, ...parsed.data };
    const rollback = job.action === 'rollback';
    const budget = dynamic ? jobBudgetMs(timeouts, rollback) : 330_000;
    try {
      if (dynamic) await this.jobs.transition(job.id, 'pending', 'running', null, undefined, budget);
      else await this.jobs.transition(job.id, 'pending', 'running');
    } catch (error) { if (error instanceof DeployConflictError) return; throw error; }
    const controller = new AbortController(); this.active.add(controller);
    const timer = setTimeout(() => controller.abort(), budget);
    let resolved: ResolvedVariables = { values: {}, secrets: [] };
    // 业务步骤和心跳有独立配额，输出耗尽也保留最终状态与故障建议。
    let systemBytes = 0;
    const log: DeployLog = async (content, stream = 'system') => {
      if (stream === 'system') {
        content = redactBuildLog(content, resolved.secrets);
        systemBytes += Buffer.byteLength(content);
        if (systemBytes > 192 * 1024) return;
      }
      await this.logs.append({ deploymentId, stream, content });
    };
    try {
      if (this.stopping) controller.abort();
      controller.signal.throwIfAborted();
      if (dynamic && (!parsed.success || !deployExecutionFields.mirrors.safeParse(target?.mirrors).success)) {
        throw new SshDeployError('deploy_settings_invalid');
      }
      const build = await this.builds.get(job.buildId);
      if (!target || target.disabledAt || !build || build.projectId !== job.projectId || build.status !== 'succeeded' || !build.artifactKey || !build.artifactSha256) throw new Error('deploy_input_unavailable');
      if (job.action !== 'rollback') resolved = await this.variables(job.projectId, job.environmentId);
      const retained = (await this.jobs.retained(target.id)).flatMap(row => row.releaseId ? [row.releaseId] : []);
      const domains = job.mode && job.mode !== 'static' ? await this.jobs.boundNames?.(job.projectId, target.id) : [];
      const keep = await this.deployer.run(job, target, { key: build.artifactKey, sha256: build.artifactSha256 }, retained, log, controller.signal, resolved.values, domains, timeouts, resolved.secrets);
      controller.signal.throwIfAborted();
      // Final log is persisted before terminal status, so SSE's terminal high-water snapshot includes it.
      await log('部署任务完成。\n');
      await this.jobs.transition(job.id, 'running', job.action === 'rollback' ? 'rolled_back' : 'succeeded', null, keep);
    } catch (error) {
      const code = controller.signal.aborted ? 'deploy_timeout_or_shutdown' : deployErrorCode(error);
      const phase = (Object.keys(timeouts) as DeployPhase[]).find(key => code === 'deploy_' + key + '_timeout');
      if (phase) {
        await log(`[${phase}] ${phaseNames[phase]}超时（${timeouts[phase]} 秒）。请在部署目标中增加时限、检查网络或启用国内镜像。\n`);
      } else if (code === 'deploy_remote_timeout') {
        await log(`远端发布总时限已到（${remoteSeconds(timeouts, rollback)} 秒）。请检查网络、代理与远端清理状态，并核对部署目标时限。\n`);
      } else if (code === 'deploy_settings_invalid') {
        await log('部署目标的阶段时限或镜像源格式无效，请重新检查后保存。\n');
      }
      if (target?.mirrors && target.mirrors.preset !== 'disabled' && /^deploy_(build|pull)_(failed|timeout)$/.test(code)) {
        await log('已启用镜像源，请检查其可用性、证书和网络，或在部署目标中更换或关闭镜像源。\n');
      }
      await log(`部署失败：${code}。请查看主机状态后创建新任务。\n`);
      await this.jobs.transition(job.id, 'running', 'failed', code);
    } finally { resolved.values = {}; resolved.secrets = []; clearTimeout(timer); this.active.delete(controller); }
  }
}
