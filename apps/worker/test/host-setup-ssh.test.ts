import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encryptDeployKey, type DeployTargetRow } from '@forgekit/db';
import { hostProbeCommand, hostSetupStepCommand, osReleaseCommand, planHostSetup } from '@forgekit/stack-detect';
import { SshHostSetupHost } from '../src/host-setup-ssh';
import * as ssh from '../src/ssh-command';

const id = randomUUID();
const key = randomBytes(32);
const host = new SshHostSetupHost(key);
const target: DeployTargetRow = {
  id, projectId: id, kind: 'ssh', name: 'test', host: 'example.org', port: 22, username: 'deploy',
  hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site', retention: 5, disabledAt: null, currentReleaseId: null,
  encryptedPrivateKey: encryptDeployKey('test-only', key, id, id), createdBy: id, createdAt: new Date(), updatedAt: new Date(),
  mode: 'compose', config: null, proxyListen: null,
};
const signal = new AbortController().signal;
const debian = 'ID=debian\nVERSION_CODENAME=bookworm\nFK_OS_DONE';
const occupied = [
  'FK_NGINX_PATH=/www/server/nginx/sbin/nginx', 'FK_NGINX_V=openresty sensitive-remote-output',
  'FK_PORT80=LISTEN 0 511 0.0.0.0:80 0.0.0.0:* users:(("nginx",pid=123,fd=8))', 'FK_PROBE_DONE',
].join('\n');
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
      if (command === osReleaseCommand) return debian;
      return command === hostProbeCommand ? occupied : 'sensitive-remote-output';
    });
    const plan = await host.plan(target, 'aliyun', signal);
    expect(commands).toEqual([osReleaseCommand, hostProbeCommand]);
    expect(plan.coexistence).toMatchObject({
      port80InUse: true, port80Owner: 'baota', nginxKind: 'baota', suggestedProxyListen: '127.0.0.1:18090',
    });
    expect(JSON.stringify(plan)).not.toContain('sensitive-remote-output');
    expect(plan.steps.find(step => step.id === 'nginx_config')!.command).toContain('/srv/site');
    const progress: string[] = [];
    await host.execute(target, plan, async line => { progress.push(line); }, signal);
    expect(commands[2]).toContain('sudo -n true');
    expect(commands.slice(3)).toEqual(plan.steps.map(step => hostSetupStepCommand(step.command) + ' >/dev/null 2>&1'));
    expect(progress).toHaveLength(plan.steps.length * 2);
    expect(progress.join('')).not.toContain('sensitive-remote-output');
    expect(files.every(file => !existsSync(file))).toBe(true);
  });

  it('使用目标指定的 IPv6 监听地址生成共存片段', async () => {
    vi.spyOn(ssh, 'boundedCommand').mockImplementation(async (_, args) =>
      args.at(-1) === osReleaseCommand ? debian : occupied);
    const proxyListen = '[::1]:18091';
    const plan = await host.plan({ ...target, proxyListen }, 'none', signal);
    expect(plan.coexistence?.suggestedProxyListen).toBe(proxyListen);
    expect(plan.coexistence?.reverseProxySnippet).toContain('proxy_pass http://[::1]:18091;');
  });

  it.each(['失败', '输出截断'])('共存探测%s时仍按原目标配置生成计划', async failure => {
    vi.spyOn(ssh, 'boundedCommand').mockImplementation(async (program, args) => {
      if (program === 'ssh-keygen') return '';
      if (args.at(-1) === osReleaseCommand) return debian;
      if (failure === '失败') throw new ssh.SshDeployError('ssh_command_failed');
      return occupied.replace('FK_PROBE_DONE', '');
    });
    const proxyListen = '127.0.0.1:18091';
    await expect(host.plan({ ...target, proxyListen }, 'none', signal)).resolves.toEqual(
      planHostSetup({ distro: 'debian', codename: 'bookworm', basePath: '/srv/site', username: 'deploy', proxyListen }),
    );
  });

  it('共存探测期间取消任务时终止规划', async () => {
    const controller = new AbortController();
    vi.spyOn(ssh, 'boundedCommand').mockImplementation(async (_, args) => {
      if (args.at(-1) === hostProbeCommand) {
        controller.abort(new Error('cancelled'));
        throw new ssh.SshDeployError('deploy_timeout_or_shutdown');
      }
      return debian;
    });
    await expect(host.plan(target, 'none', controller.signal)).rejects.toThrow('cancelled');
  });

  it.each(['ssh_command_failed', 'ssh_host_key_mismatch'])('权限或主机公钥失败立即停止 %s', async code => {
    const run = vi.spyOn(ssh, 'boundedCommand').mockImplementation(async (program, args) => {
      if (program === 'ssh-keygen') return '';
      if (args.at(-1) === osReleaseCommand) return debian;
      if (args.at(-1) === hostProbeCommand) return occupied;
      throw new ssh.SshDeployError(code);
    });
    const plan = await host.plan(target, 'none', signal);
    await expect(host.execute(target, plan, async () => {}, signal)).rejects.toThrow(
      code === 'ssh_command_failed' ? 'host_setup_sudo_required' : code);
    expect(run.mock.calls.filter(([program]) => program === 'ssh')).toHaveLength(3);
  });

  it('拒绝未支持或伪造的发行版信息', async () => {
    const mock = vi.spyOn(ssh, 'boundedCommand').mockResolvedValue('ID=unknown');
    await expect(host.plan(target, 'none', signal)).rejects.toThrow('host_setup_unsupported');
    mock.mockResolvedValue('ID=ubuntu\nVERSION_CODENAME=$(bad)\nFK_OS_DONE');
    await expect(host.plan(target, 'none', signal)).rejects.toThrow('host_setup_os_detect_failed');
  });
});
