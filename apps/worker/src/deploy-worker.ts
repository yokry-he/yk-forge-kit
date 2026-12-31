import { workerErrorDetails } from './diagnostics';
import { isAbsolute } from 'node:path';
import { Queue, Worker } from 'bullmq';
import { DEPLOY_TIMEOUT_DEFAULTS_KEY, resolveDeployTimeouts, DEPLOY_JOB_NAME, DEPLOY_QUEUE_NAME, HOST_SETUP_JOB_NAME, HOST_SETUP_PLAN_JOB_NAME, type HostSetupPlanJob, PREFLIGHT_JOB_NAME, type PreflightJob, type DeployJobPayload, type HostSetupJobPayload } from '@forgekit/contracts';
import { LocalFsArtifactStore } from '@forgekit/artifact-store';
import { BuildRepository, EnvironmentVariableRepository, DeployConflictError, DeployLogRepository, DeployRepository, deployEncryptionKey, HostSetupLogRepository, HostSetupRepository, HostSetupConflictError, HostSetupNotFoundError, type DatabaseClient } from '@forgekit/db';
import { DeployProcessor } from './deploy-processor';
import { SshDeployer } from './ssh-deployer';
import { HostSetupProcessor } from './host-setup-processor';
import { SshHostSetupHost } from './host-setup-ssh';
import type { resolveWorkerConfig } from './config';

export async function startDeployWorker(client: DatabaseClient, config: ReturnType<typeof resolveWorkerConfig>,
  env = process.env, log: (event: Record<string, unknown>) => void = event => console.log(JSON.stringify(event))) {
  if (!env.FORGEKIT_DEPLOY_ENCRYPTION_KEY) return { close: async () => {} };
  const defaults = resolveDeployTimeouts(null, env);
  const key = deployEncryptionKey(env.FORGEKIT_DEPLOY_ENCRYPTION_KEY);
  const artifactDir = env.FORGEKIT_ARTIFACT_DIR;
  if (!artifactDir || !isAbsolute(artifactDir)) throw new Error('deploy_artifact_dir_required');
  const jobs = new DeployRepository(client.db);
  const deployer = new SshDeployer(new LocalFsArtifactStore(artifactDir), key);
  const processor = new DeployProcessor(jobs, new BuildRepository(client.db), new DeployLogRepository(client.db),
    deployer,
    (projectId, environmentId) => new EnvironmentVariableRepository(client.db).resolve(projectId, environmentId), defaults);
  const hostSetupJobs = new HostSetupRepository(client.db);
  const hostSetup = new HostSetupProcessor(hostSetupJobs, jobs, new HostSetupLogRepository(client.db), new SshHostSetupHost(key), deployer);
  const queue = new Queue<DeployJobPayload>(DEPLOY_QUEUE_NAME, { connection: { ...config.connection, maxRetriesPerRequest: 1 } });
  const worker = new Worker<DeployJobPayload | PreflightJob | HostSetupPlanJob | HostSetupJobPayload>(DEPLOY_QUEUE_NAME, async job => {
    if (job.name === PREFLIGHT_JOB_NAME) {
      if (Date.now() - job.timestamp > 30000) throw new Error('preflight_expired');
      return processor.preflight(job.data);
    }
    if (job.name === HOST_SETUP_PLAN_JOB_NAME) {
      if (Date.now() - job.timestamp > 30000) throw new Error('host_setup_plan_expired');
      return hostSetup.plan(job.data);
    }
    if (job.name === HOST_SETUP_JOB_NAME) return hostSetup.process(job.data, job.id);
    return processor.process(job.data, job.id);
  }, {
    connection: { ...config.connection, maxRetriesPerRequest: null }, concurrency: config.concurrency, autorun: false, maxStalledCount: 1,
  });
  worker.on('error', error => log({ event: 'deploy_worker_error', ...workerErrorDetails(error) })); queue.on('error', error => log({ event: 'deploy_queue_error', ...workerErrorDetails(error) }));
  worker.on('failed', job => log({ event: 'deploy_job_failed', deploymentId: job?.id }));
  let closing = false, timer: ReturnType<typeof setTimeout> | undefined, task: Promise<void> | undefined;
  const fail = async (id: string, from: 'pending' | 'running', code: string) => {
    try { await jobs.transition(id, from, 'failed', code); }
    catch (error) { if (!(error instanceof DeployConflictError)) throw error; }
  };
  const failHostSetup = async (id: string, from: 'pending' | 'running', code: string) => {
    try { await hostSetupJobs.transition(id, from, 'failed', undefined, code); }
    catch (error) { if (!(error instanceof HostSetupConflictError) && !(error instanceof HostSetupNotFoundError)) throw error; }
  };
  const reconcile = async () => {
    // 控制台读取的是 Worker 的有效默认值。只共享五个数字，不暴露其他环境变量。
    try {
      await (await queue.client).set(DEPLOY_TIMEOUT_DEFAULTS_KEY, JSON.stringify(defaults), { PX: Math.max(30000, config.heartbeatMs * 3) });
    } catch (error) {
      // 展示用快照不可用时仍应继续处理队列中的失联任务。
      log({ event: 'deploy_timeout_defaults_unavailable', ...workerErrorDetails(error) });
    }
    for (const row of await jobs.stale('pending', new Date(Date.now() - 30000))) {
      const job = await queue.getJob(row.id);
      const state = await job?.getState();
      if (state === 'failed' || state === 'completed') await fail(row.id, 'pending', 'deploy_queue_ended');
      else if (!job) await queue.add(DEPLOY_JOB_NAME, { deploymentId: row.id }, { jobId: row.id, attempts: 3,
        backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: 1000, removeOnFail: 1000 });
    }
    // running 转换已记录实际截止时间。另给队列续锁和终态写入留 60 秒。
    // 部署任务没有固定 TTL，BullMQ 自动续锁，短时预检和准备计划仍单独过期。
    for (const row of await jobs.stale('running', new Date(Date.now() - 60000))) {
      const state = await (await queue.getJob(row.id))?.getState();
      if (!state || state === 'failed' || state === 'completed') await fail(row.id, 'running', 'deploy_worker_lost_check_remote');
    }
    // 主机准备任务：pending 与 running 的陈旧行仍需归位，避免卡在队列外。
    for (const row of await hostSetupJobs.stalePending(new Date(Date.now() - 60000))) {
      const job = await queue.getJob(row.id);
      if (!job || ['failed', 'completed'].includes(String(await job.getState()))) await failHostSetup(row.id, 'pending', 'host_setup_queue_ended');
    }
    for (const row of await hostSetupJobs.staleRunning(new Date(Date.now() - 660000))) {
      const job = await queue.getJob(row.id);
      const state = job ? await job.getState() : undefined;
      if (!state || state === 'failed' || state === 'completed') await failHostSetup(row.id, 'running', 'host_setup_worker_lost');
    }
  };
  let startupTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([(async () => { await queue.waitUntilReady(); await worker.waitUntilReady(); await reconcile(); })(),
      new Promise<never>((_, reject) => { startupTimer = setTimeout(() => reject(new Error('deploy_worker_startup_timeout')), 10000); })]);
  } catch (error) { await Promise.allSettled([worker.close(true), queue.close()]); key.fill(0); throw error; }
  finally { clearTimeout(startupTimer); }
  const running = worker.run().catch(error => log({ event: 'deploy_worker_run_error', ...workerErrorDetails(error) }));
  const schedule = () => { task = reconcile().catch(error => log({ event: 'deploy_reconcile_failed', ...workerErrorDetails(error) })).finally(() => {
    if (!closing) timer = setTimeout(schedule, config.heartbeatMs);
  }); };
  timer = setTimeout(schedule, config.heartbeatMs);
  log({ event: 'deploy_worker_ready' });
  return { async close() {
    closing = true; clearTimeout(timer); await worker.pause(true); processor.shutdown(); hostSetup.shutdown(); await task;
    await worker.close(); await running; await queue.close(); key.fill(0);
  } };
}
