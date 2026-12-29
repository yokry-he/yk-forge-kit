import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DeployTargetCreateSchema, type HostSetupMirror, type HostSetupPlan } from '@forgekit/contracts';
import { decryptDeployKey, type DeployTargetRow } from '@forgekit/db';
import {
  detectDistro, hostProbeCommand, hostSetupStepCommand, osReleaseCommand, parseHostProbeOutput,
  parseOsReleaseOutput, planHostSetup, type HostProbe,
} from '@forgekit/stack-detect';
import { boundedCommand, SshDeployError, sshArguments } from './ssh-command';

const sudoCheckCommand = 'export PATH="$PATH:/usr/local/bin:/usr/sbin:/sbin"; command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1 || { echo host_setup_sudo; exit 1; }';

export interface HostSetupHost {
  plan(target: DeployTargetRow, mirror: HostSetupMirror, signal: AbortSignal): Promise<HostSetupPlan>;
  execute(target: DeployTargetRow, plan: HostSetupPlan, line: (value: string) => Promise<void>, signal: AbortSignal): Promise<void>;
}

/** 独立平台主机准备通道：只跑规划好的固定命令，任何请求参数不进入未转义的 shell 片段。 */
export class SshHostSetupHost implements HostSetupHost {
  constructor(private readonly encryptionKey: Buffer) {}
  private async connect<T>(target: DeployTargetRow, signal: AbortSignal,
    task: (ssh: (command: string) => Promise<string>) => Promise<T>) {
    if (!target.encryptedPrivateKey) throw new SshDeployError('deploy_target_incomplete');
    const validated = DeployTargetCreateSchema.omit({ privateKey: true }).parse({ name: target.name, host: target.host, port: target.port,
      username: target.username, hostKey: target.hostKey, basePath: target.basePath, retention: target.retention });
    const work = await mkdtemp(join(tmpdir(), 'forgekit-hostsetup-'));
    let plaintext: Buffer | undefined;
    try {
      plaintext = decryptDeployKey(target.encryptedPrivateKey, this.encryptionKey, target.projectId, target.id);
      const keyFile = join(work, 'identity'), hostsFile = join(work, 'known_hosts');
      await writeFile(keyFile, plaintext, { mode: 0o600 }); plaintext.fill(0); plaintext = undefined;
      await writeFile(hostsFile, `forgekit-target ${validated.hostKey}\n`, { mode: 0o600 });
      await boundedCommand('ssh-keygen', ['-y', '-P', '', '-f', keyFile], signal);
      const raw = (command: string) => boundedCommand('ssh', sshArguments(validated, keyFile, hostsFile, command), signal);
      return await task(raw);
    } finally { plaintext?.fill(0); await rm(work, { recursive: true, force: true }); }
  }

  async plan(target: DeployTargetRow, mirror: HostSetupMirror, signal: AbortSignal): Promise<HostSetupPlan> {
    return this.connect(target, signal, async (ssh) => {
      let output: string;
      try { output = await ssh(osReleaseCommand); }
      catch (error) { throw hostSetupError(error); }
      let release;
      try { release = parseOsReleaseOutput(output); }
      catch { throw new SshDeployError('host_setup_os_detect_failed'); }
      const distro = detectDistro(release);
      if (distro === 'unknown') throw new SshDeployError('host_setup_unsupported');
      let probe: HostProbe | undefined;
      try { probe = parseHostProbeOutput(await ssh(hostProbeCommand)); }
      catch {
        // 共存提示是可选信息。探测失败或输出不完整时仍可规划，但不能吞掉任务取消。
        signal.throwIfAborted();
        probe = undefined;
      }
      try {
        return planHostSetup({ distro, mirror, username: target.username!, basePath: target.basePath!,
          versionId: release.versionId, codename: release.codename, probe, proxyListen: target.proxyListen });
      } catch { throw new SshDeployError('host_setup_os_detect_failed'); }
    });
  }

  async execute(target: DeployTargetRow, plan: HostSetupPlan, line: (value: string) => Promise<void>, signal: AbortSignal) {
    await this.connect(target, signal, async ssh => {
      if (!plan.requiresSudo || plan.distro === 'unknown') throw new SshDeployError('host_setup_unsupported');
      try { await ssh(sudoCheckCommand); }
      catch (error) {
        if (error instanceof SshDeployError && error.message === 'ssh_command_failed') throw new SshDeployError('host_setup_sudo_required');
        throw error;
      }
      for (const step of plan.steps) {
        signal.throwIfAborted();
        // 日志只记录本地生成的步骤，仓库诊断、sudo 错误或远端自定义输出均不得持久化。
        await line(`▸ ${step.summary}\n`);
        try { await ssh(hostSetupStepCommand(step.command) + ' >/dev/null 2>&1'); }
        catch (error) { throw hostSetupError(error); }
        await line(`✓ ${step.id}\n`);
      }
    });
  }
}

function hostSetupError(error: unknown): SshDeployError {
  if (error instanceof SshDeployError) {
    if (error.message === 'ssh_command_failed') return new SshDeployError('host_setup_step_failed');
    return error;
  }
  return new SshDeployError('host_setup_step_failed');
}

export function hostSetupErrorCode(error: unknown): string {
  if (error instanceof SshDeployError) {
    const codes = ['host_setup_step_failed', 'host_setup_sudo_required', 'host_setup_unsupported', 'host_setup_os_detect_failed',
      'ssh_auth_failed', 'ssh_host_key_mismatch', 'ssh_command_failed', 'deploy_target_incomplete'];
    return codes.includes(error.message) ? error.message : 'host_setup_step_failed';
  }
  return 'host_setup_step_failed';
}
