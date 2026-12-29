import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encryptDeployKey, type DeployTargetRow } from '@forgekit/db';
import { hostSetupStepCommand, osReleaseCommand } from '@forgekit/stack-detect';
import { SshHostSetupHost } from '../src/host-setup-ssh';
import * as ssh from '../src/ssh-command';

const id = randomUUID();
const key = randomBytes(32);
const host = new SshHostSetupHost(key);
const target: DeployTargetRow = {
  id, projectId: id, kind: 'ssh', name: 'test', host: 'example.org', port: 22, username: 'deploy',
  hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site', retention: 5, disabledAt: null, currentReleaseId: null,
  encryptedPrivateKey: encryptDeployKey('test-only', key, id, id), createdBy: id, createdAt: new Date(), updatedAt: new Date(),
  mode: 'compose', config: null,
};
const signal = new AbortController().signal;
const debian = 'ID=debian\nVERSION_CODENAME=bookworm\nFK_OS_DONE';
afterEach(() => vi.restoreAllMocks());

describe('SSH 主机准备适配器', () => {
  it('只读探测、逐步 sudo、固定主机公钥且不记录远端输出', async () => {
    const commands: string[] = [];
    const files: string[] = [];
    vi.spyOn(ssh, 'boundedCommand').mockImplementation(async (program, args) => {
      if (program === 'ssh-keygen') return '';
      expect(args).toContain('StrictHostKeyChecking=yes');
      files.push(args[args.indexOf('-i') + 1]!);
      const command = args.at(-1)!;
      commands.push(command);
      return command === osReleaseCommand ? debian : 'sensitive-remote-output';
    });
    const plan = await host.plan(target, 'aliyun', signal);
    expect(commands).toEqual([osReleaseCommand]);
    expect(plan.steps.find(step => step.id === 'nginx_config')!.command).toContain('/srv/site');
    const progress: string[] = [];
    await host.execute(target, plan, async line => { progress.push(line); }, signal);
    expect(commands[1]).toContain('sudo -n true');
    expect(commands.slice(2)).toEqual(plan.steps.map(step => hostSetupStepCommand(step.command) + ' >/dev/null 2>&1'));
    expect(progress).toHaveLength(plan.steps.length * 2);
    expect(progress.join('')).not.toContain('sensitive-remote-output');
    expect(files.every(file => !existsSync(file))).toBe(true);
  });

  it.each(['ssh_command_failed', 'ssh_host_key_mismatch'])('权限或主机公钥失败立即停止 %s', async code => {
    const run = vi.spyOn(ssh, 'boundedCommand').mockImplementation(async (program, args) => {
      if (program === 'ssh-keygen') return '';
      if (args.at(-1) === osReleaseCommand) return debian;
      throw new ssh.SshDeployError(code);
    });
    const plan = await host.plan(target, 'none', signal);
    await expect(host.execute(target, plan, async () => {}, signal)).rejects.toThrow(
      code === 'ssh_command_failed' ? 'host_setup_sudo_required' : code);
    expect(run.mock.calls.filter(([program]) => program === 'ssh')).toHaveLength(2);
  });

  it('拒绝未支持或伪造的发行版信息', async () => {
    const mock = vi.spyOn(ssh, 'boundedCommand').mockResolvedValue('ID=unknown');
    await expect(host.plan(target, 'none', signal)).rejects.toThrow('host_setup_unsupported');
    mock.mockResolvedValue('ID=ubuntu\nVERSION_CODENAME=$(bad)\nFK_OS_DONE');
    await expect(host.plan(target, 'none', signal)).rejects.toThrow('host_setup_os_detect_failed');
  });
});
