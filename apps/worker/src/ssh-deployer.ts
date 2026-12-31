import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { analyzeDirectory } from '@forgekit/stack-detect';
import { safeRelativePath, type LocalFsArtifactStore } from '@forgekit/artifact-store';
import { decryptDeployKey, type DeploymentRow, type DeployTargetRow } from '@forgekit/db';
import { resolveDeployTimeouts, type DeployTimeouts, DeployConfigSchema, DeployModeSchema, PreflightErrorSchema, type DeployPreflight, VariableNameSchema, DeployTargetCreateSchema } from '@forgekit/contracts';
import { DeployOutput, type DeployLog } from './deploy-output';
import { streamingCommand, boundedCommand, SshDeployError, sshArguments } from './ssh-command';
import { releaseRoot, releaseScript, retentionPlan, shellQuote } from './ssh-release';

import { checkContainerResult, containerCommand } from './container-release';
import { parsePreflight, preflightCommand } from './ssh-preflight';

export interface Deployer {
  preflight?(target: DeployTargetRow, signal: AbortSignal): Promise<DeployPreflight>;
  run(job: DeploymentRow, target: DeployTargetRow, artifact: { key: string; sha256: string }, retained: string[],
    log: DeployLog, signal: AbortSignal, variables?: Readonly<Record<string, string>>, domains?: string[], timeouts?: DeployTimeouts, secrets?: readonly string[]): Promise<string[]>;
}
interface ReleaseStream {
  log: DeployLog;
  timeouts: DeployTimeouts;
  secrets: readonly string[];
}
/** 仅动态发布的固定帧协议可以输出经过脱敏的日志。 */
export class SshDeployer implements Deployer {
  constructor(private readonly store: Pick<LocalFsArtifactStore, 'list' | 'open'>, private readonly encryptionKey: Buffer) {}
  private async connect<T>(target: DeployTargetRow, signal: AbortSignal,
    task: (work: string, base: string, ssh: (command: string, archive?: string, release?: ReleaseStream) => Promise<string>) => Promise<T>) {
    if (!target.encryptedPrivateKey) throw new SshDeployError('deploy_target_incomplete');
    // Revalidate persisted input, including legacy B07 placeholder targets.
    const validated = DeployTargetCreateSchema.omit({ privateKey: true }).parse({ name: target.name, host: target.host, port: target.port,
      username: target.username, hostKey: target.hostKey, basePath: target.basePath, retention: target.retention });
    const work = await mkdtemp(join(tmpdir(), 'forgekit-ssh-'));
    let plaintext: Buffer | undefined;
    try {
      plaintext = decryptDeployKey(target.encryptedPrivateKey, this.encryptionKey, target.projectId, target.id);
      const keyFile = join(work, 'identity'), hostsFile = join(work, 'known_hosts');
      await writeFile(keyFile, plaintext, { mode: 0o600 }); plaintext.fill(0); plaintext = undefined;
      await writeFile(hostsFile, `forgekit-target ${validated.hostKey}\n`, { mode: 0o600 });
      // No passphrase, interactive agent or environment-based askpass is supported.
      await boundedCommand('ssh-keygen', ['-y', '-P', '', '-f', keyFile], signal);
      return await task(work, validated.basePath, async (command, archive, release) => {
        const args = sshArguments(validated, keyFile, hostsFile, command);
        if (!release) return boundedCommand('ssh', args, signal, archive);
        const output = new DeployOutput(release.log, release.timeouts, [...release.secrets, await readFile(keyFile, 'utf8')]);
        try {
          // 动态通道在帧解码器中限制单行、持久化总量和失败尾部，超量仍须读到结果。
          await streamingCommand('ssh', args, signal, Infinity, stream => output.consume(stream), { archive });
          checkContainerResult(output.getResult());
          return output.getResult();
        } catch (error) {
          await output.failureTail();
          // 远端上传超时提前关闭 stdin 时，EPIPE 不能盖过已接收的明确超时结果。
          if (error instanceof SshDeployError && error.message === 'ssh_command_failed' &&
              output.getResult() === 'FK_ERROR:deploy_upload_timeout') throw new SshDeployError('deploy_upload_timeout');
          throw error;
        }
      });
    } finally { plaintext?.fill(0); await rm(work, { recursive: true, force: true }); }
  }

  async preflight(target: DeployTargetRow, signal: AbortSignal): Promise<DeployPreflight> {
    try {
      return await this.connect(target, signal, async (_, base, ssh) =>
        parsePreflight(await ssh(preflightCommand(base, target.mode))));
    } catch (error) {
      const code = PreflightErrorSchema.safeParse(error instanceof SshDeployError ? error.message : '');
      return { ok: false, errors: [code.success ? code.data : 'ssh_command_failed'] };
    }
  }
  async run(job: DeploymentRow, target: DeployTargetRow, artifact: { key: string; sha256: string }, retained: string[],
    log: DeployLog, signal: AbortSignal, variables: Readonly<Record<string, string>> = {}, domains: string[] = [],
    timeouts = resolveDeployTimeouts(target.timeouts, process.env), secrets: readonly string[] = Object.values(variables)): Promise<string[]> {
    const releaseId = job.releaseId;
    if (!releaseId || job.projectId !== target.projectId || job.deployTargetId !== target.id) throw new SshDeployError('deploy_target_incomplete');
    const mode = DeployModeSchema.parse(job.mode ?? 'static');
    if (mode !== (target.mode ?? 'static')) throw new SshDeployError('deploy_target_incomplete');
    const config = DeployConfigSchema.parse(job.config ?? {});
    return this.connect(target, signal, async (work, basePath, ssh) => {
      const root = releaseRoot(basePath, job.projectId, target.id);
      if (mode !== 'static') {
        await log('正在检查远端 Docker、Nginx 和可用空间。\n');
        const check = parsePreflight(await ssh(preflightCommand(basePath, mode)));
        if (!check.ok) throw new SshDeployError(check.errors[0]);
      }
      const plan = job.action === 'rollback' ? { keep: retained, prune: [] } : retentionPlan(releaseId, retained, target.retention);
      if (job.action === 'rollback' && !retained.includes(releaseId)) throw new SshDeployError('release_not_retained');
      let archive: string | undefined;
      if (job.action === 'deploy') {
        // 纯镜像发布只关联构建记录。没有静态目录时，避免把无关源码传到主机。
        const imageOnly = mode === 'container' && !!config.imageRef && !config.staticDir;
        await log(imageOnly ? '正在准备镜像运行环境。\n' : '正在校验并准备发布制品。\n');
        const source = join(work, 'site'); await mkdir(source, { mode: 0o755 });
        let total = 0, count = 0, hasIndex = false;
        const manifest: Array<[string, number, string]> = [];
        for await (const path of imageOnly ? [] : this.store.list(artifact.key)) {
          signal.throwIfAborted();
          if (mode !== 'static' && (path.startsWith('.forgekit-') || path === '.env')) throw new SshDeployError('deploy_artifact_invalid');
          if (++count > 10000 || ['.forgekit-complete', '.forgekit-env'].includes(path.split('/')[0]!)) throw new SshDeployError('artifact_entry_limit');
          const file = await this.store.open(artifact.key, path);
          await mkdir(dirname(join(source, path)), { recursive: true });
          const out = await open(join(source, path), 'wx', 0o644);
          const hash = createHash('sha256'); let size = 0;
          try {
            for await (const chunk of file.body) {
              signal.throwIfAborted(); total += chunk.length; size += chunk.length;
              if (total > 104857600) throw new SshDeployError('artifact_size_limit');
              hash.update(chunk); await out.writeFile(chunk);
            }
          } finally { file.close?.(); await out.close(); }
          manifest.push([path, size, hash.digest('hex')]); if (path === 'index.html') hasIndex = true;
        }
        const digest = createHash('sha256');
        for (const entry of manifest.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) digest.update(JSON.stringify(entry) + '\n');
        if ((mode === 'static' && !hasIndex) || (!imageOnly && digest.digest('hex') !== artifact.sha256)) throw new SshDeployError('artifact_integrity_failed');
        // 只补齐本次发布私有副本中的缺失入口，保留既有文件、原始制品及其摘要。
        const paths = new Set(manifest.map(([path]) => path));
        if (mode !== 'static' && !config.imageRef && !paths.has(mode === 'compose' ? config.composeFile : 'Dockerfile')) {
          await prepareDeployFiles(source, mode, config.composeFile, signal);
          await log('已在发布副本中生成缺失的容器配置。\n');
        }
        archive = join(work, 'site.tar');
        await writeFile(archive, '', { mode: 0o600, flag: 'wx' });
        // 先在私有工作区规范权限，兼容 BSD tar 和 GNU tar。只处理已核验的普通制品文件。
        await boundedCommand('chmod', ['-R', 'u=rwX,go=rX', source], signal);
        await boundedCommand('tar', ['-cf', archive, '-C', source, '.'], signal);
        // Append a private transport entry after normalizing public site permissions.
        await writeFile(join(work, '.forgekit-env'), mode === 'static' ? serializeDotEnv(variables) : dockerEnv(variables), { mode: 0o600, flag: 'wx' });
        await boundedCommand('tar', ['-rf', archive, '-C', work, '.forgekit-env'], signal);
      }
      await log(job.action === 'rollback' ? '正在连接 SSH 主机并切换至保留版本。\n' : '正在连接 SSH 主机、上传制品并原子切换版本。\n');
      const rollback = job.action === 'rollback';
      if (mode === 'static') {
        const output = await ssh(releaseScript(root, job.id, releaseId, rollback, plan.prune, true), archive);
        if (!output.split('\n').includes('B12_DONE')) throw new SshDeployError('deploy_remote_result_invalid');
      } else {
        await log('候选服务通过健康检查后才会切换代理。\n');
        await ssh(containerCommand({ basePath, projectId: job.projectId, targetId: target.id, domains,
          operation: job.id, releaseId, mode, config, rollback, prune: plan.prune, proxyListen: target.proxyListen,
          timeouts, mirrors: target.mirrors }), archive, { log, timeouts, secrets });
      }
      await log('远端版本切换和保留期清理已完成。\n');
      return plan.keep;
    });
  }
}

// 保留原静态适配器的导出，所有模式共用 SSH pin、摘要校验和私有归档。
export { SshDeployer as SshStaticDeployer, type Deployer as StaticDeployer };

export function dockerEnv(variables: Readonly<Record<string, string>>) {
  return Object.entries(variables).map(([key, value]) => {
    if (/[\r\n\0]/.test(value)) throw new SshDeployError('deploy_environment_invalid');
    return VariableNameSchema.parse(key) + '=' + value + '\n';
  }).join('');
}

/** POSIX .env assignments: quoted literals, including multiline values; never execute values. */
export function serializeDotEnv(variables: Readonly<Record<string, string>>): string {
  return Object.entries(variables).sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${VariableNameSchema.parse(name)}=${shellQuote(value)}\n`).join('');
}

export async function prepareDeployFiles(source: string, mode: 'container' | 'compose', composeFile: string, signal: AbortSignal) {
  const { preview } = await analyzeDirectory(source);
  const entry = mode === 'compose' ? composeFile : 'Dockerfile';
  if (preview.mode !== mode || !preview.files.some(file => file.path === entry)) {
    throw new SshDeployError('deploy_artifact_invalid');
  }
  for (const file of preview.files) {
    signal.throwIfAborted();
    if (file.existing) continue;
    await writeFile(join(source, ...safeRelativePath(file.path)), file.content, { flag: 'wx', mode: 0o644 });
  }
}
