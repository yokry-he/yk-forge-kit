import { setTimeout as delay } from 'node:timers/promises';
import { Injectable, Logger, ServiceUnavailableException, type OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { DEPLOY_JOB_NAME, DEPLOY_QUEUE_NAME, DeployJobPayloadSchema, type DeployJobPayload, PREFLIGHT_JOB_NAME, type PreflightJob, DeployPreflightSchema } from '@forgekit/contracts';

import { resolveBuildRedisConfig } from './build-queue.service';

@Injectable()
export class DeployQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(DeployQueueService.name);
  private readonly connection = resolveBuildRedisConfig(process.env);
  private queue?: Queue<DeployJobPayload | PreflightJob>;
  requireConfigured(): void {
    if (!this.connection) throw new ServiceUnavailableException('部署队列尚未配置 REDIS_URL。');
  }
  private async ready() {
    this.requireConfigured();
    if (!this.queue) {
      this.queue = new Queue<DeployJobPayload | PreflightJob>(DEPLOY_QUEUE_NAME, { connection: this.connection! });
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
  // 短时只读探测沿用部署队列，仅传项目与目标 ID。结果只允许固定错误码。
  async preflight(projectId: string, targetId: string) {
    const queue = await this.ready();
    try {
      const job = await queue.add(PREFLIGHT_JOB_NAME, { projectId, targetId }, {
        attempts: 1, removeOnComplete: { age: 60, count: 500 }, removeOnFail: 100,
      });
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        await delay(350);
        const current = await queue.getJob(job.id!);
        if (!current || current.failedReason) break;
        if (current.finishedOn) return DeployPreflightSchema.parse(current.returnvalue);
      }
    } catch { throw new ServiceUnavailableException('主机预检暂不可用。'); }
    throw new ServiceUnavailableException('主机预检超时或失败，请检查部署 Worker。');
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
