import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { ConflictException, Injectable, Logger, ServiceUnavailableException, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { DEPLOY_JOB_NAME, DEPLOY_QUEUE_NAME, DEPLOY_TIMEOUT_DEFAULTS_KEY, DeployTimeoutsSchema, resolveDeployTimeouts,
  DeployJobPayloadSchema, type DeployJobPayload, PREFLIGHT_JOB_NAME, type PreflightJob, DeployPreflightSchema } from '@forgekit/contracts';

import { HOST_SETUP_JOB_NAME, HOST_SETUP_PLAN_JOB_NAME, HostSetupPlanSchema, HostSetupJobPayloadSchema,
  type HostSetupPlanJob, type HostSetupJobPayload } from '@forgekit/contracts';
import { hostSetupPlanHash } from '@forgekit/stack-detect';
import { resolveBuildRedisConfig } from './build-queue.service';

type DeployTask = DeployJobPayload | PreflightJob | HostSetupPlanJob | HostSetupJobPayload;

// 绑定操作者、项目、目标版本和镜像。一次性凭证仅保存摘要，Redis 中不存 SSH 凭据。
function planKey(input: HostSetupPlanJob, actor: string, token: string) {
  return ['host-setup', input.projectId, input.targetId, input.targetVersion, input.mirror, actor, token].join(':');
}

@Injectable()
export class DeployQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(DeployQueueService.name);
  private readonly connection = resolveBuildRedisConfig(process.env);
  private queue?: Queue<DeployTask>;
  requireConfigured(): void {
    if (!this.connection) throw new ServiceUnavailableException('部署队列尚未配置 REDIS_URL。');
  }
  // 表单优先展示 Worker 公布的默认值。只在未配置队列或没有快照时回退，读取失败时避免误导操作者。
  async timeoutDefaults() {
    if (this.connection) {
      let value: string | null;
      try {
        const client = await (await this.ready()).client;
        value = await client.get(DEPLOY_TIMEOUT_DEFAULTS_KEY);
      }
      catch { throw new ServiceUnavailableException('部署队列暂时无法读取超时默认值。'); }
      if (value != null) {
        try { return DeployTimeoutsSchema.parse(JSON.parse(value)); }
        catch { throw new ServiceUnavailableException('部署 Worker 提供的超时默认值无效。'); }
      }
    }
    try { return resolveDeployTimeouts(null, process.env); }
    catch { throw new ServiceUnavailableException('部署超时默认值无效，请管理员检查 DEPLOY_*_TIMEOUT_SECONDS 配置。'); }
  }
  private async ready() {
    this.requireConfigured();
    if (!this.queue) {
      this.queue = new Queue<DeployTask>(DEPLOY_QUEUE_NAME, { connection: this.connection! });
      this.queue.on('error', this.onError);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([this.queue.waitUntilReady(), new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('queue_connection_timeout')), 3500);
      })]);
      return this.queue;
    } catch { throw new ServiceUnavailableException('部署队列暂不可用。'); }
    finally { clearTimeout(timer); }
  }
  // 只读操作共用短时队列，SSH 钥匙及连接参数始终留在 Worker 一侧。
  private async probe(name: string, input: PreflightJob | HostSetupPlanJob): Promise<unknown> {
    const queue = await this.ready();
    try {
      const job = await queue.add(name, input, {
        attempts: 1, removeOnComplete: { age: 60, count: 500 }, removeOnFail: 100,
      });
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        await delay(350);
        const current = await queue.getJob(job.id!);
        if (!current || current.failedReason) break;
        if (current.finishedOn) return current.returnvalue;
      }
    } catch { throw new ServiceUnavailableException('主机探测暂不可用。'); }
    throw new ServiceUnavailableException('主机探测超时或失败，请检查操作系统、SSH 和部署 Worker。');
  }
  async preflight(projectId: string, targetId: string) {
    const result = DeployPreflightSchema.safeParse(await this.probe(PREFLIGHT_JOB_NAME, { projectId, targetId }));
    if (!result.success) throw new ServiceUnavailableException('主机预检结果无效。');
    return result.data;
  }
  async planSetup(input: HostSetupPlanJob, actor: string) {
    const result = HostSetupPlanSchema.safeParse(await this.probe(HOST_SETUP_PLAN_JOB_NAME, input));
    if (!result.success || result.data.distro === 'unknown' || !result.data.steps.length || result.data.mirror !== input.mirror) {
      throw new ServiceUnavailableException('主机准备计划不可用。');
    }
    const planToken = randomUUID();
    try {
      const client = await (await this.ready()).client;
      await client.set(planKey(input, actor, planToken), hostSetupPlanHash(result.data), { EX: 300 });
    } catch { throw new ServiceUnavailableException('主机准备确认服务不可用。'); }
    return { ...result.data, planToken };
  }
  async takePlan(input: HostSetupPlanJob, actor: string, planToken: string) {
    let hash;
    try {
      const client = await (await this.ready()).client;
      const key = planKey(input, actor, planToken);
      hash = await client.get(key);
      // 随机键只写一次。并发确认时，仅删除成功者可创建任务，过期也会返回 0。
      if (!hash || await client.del(key) !== 1) hash = null;
    } catch { throw new ServiceUnavailableException('主机准备确认服务不可用。'); }
    if (!hash || !/^[a-f0-9]{64}$/.test(hash)) throw new ConflictException('计划已失效，请重新查看并确认。');
    return hash;
  }
  async enqueueSetup(input: HostSetupJobPayload) {
    const queue = await this.ready();
    try {
      await queue.add(HOST_SETUP_JOB_NAME, HostSetupJobPayloadSchema.parse(input), {
        jobId: input.jobId, attempts: 1, removeOnComplete: 1000, removeOnFail: 1000,
      });
    } catch { throw new ServiceUnavailableException('主机准备队列暂不可用。'); }
  }
  async enqueue(deploymentId: string): Promise<void> {
    const queue = await this.ready();
    const payload = DeployJobPayloadSchema.parse({ deploymentId });
    try {
      await queue.add(DEPLOY_JOB_NAME, payload, { jobId: deploymentId, attempts: 3,
        backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: 1000, removeOnFail: 1000 });
    } catch { throw new ServiceUnavailableException('部署队列暂不可用。'); }
  }
  private readonly onError = () => this.logger.warn('部署队列连接不可用。');
  async onModuleDestroy(): Promise<void> { await this.queue?.close(); }
}
