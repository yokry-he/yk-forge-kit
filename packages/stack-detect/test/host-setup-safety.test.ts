import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { detectDistro, hostSetupStepCommand, parseOsReleaseOutput, planHostSetup } from '../src/host-setup.js';

describe('主机准备命令与输入边界', () => {
  it.each([
    ['ubuntu', '24.04', 'noble', '/ubuntu'],
    ['debian', '12', 'bookworm', '/debian'],
    ['centos', '9', '', '/centos/9/'],
    ['rocky', '9.3', '', '/centos/9/'],
    ['almalinux', '8.10', '', '/centos/8/'],
    ['opencloudos', '9.2', '', '/centos/9/'],
    ['alinux', '3.2104', '', '/centos/8/'],
  ])('识别 %s，检查源、签名、重入保护与 POSIX 语法', (id, version, code, path) => {
    const os = parseOsReleaseOutput(`ID='${id}'\nVERSION_ID="${version}"\nVERSION_CODENAME=${code}\nFK_OS_DONE`);
    const distro = detectDistro(os);
    expect(distro).toBe(id);
    const plan = planHostSetup({ distro, codename: os.codename, versionId: os.versionId, mirror: 'tencent' });
    const repo = plan.steps.find(s => s.id === 'docker_repo')!.command;
    expect(repo).toContain('mirrors.tencent.com/docker-ce/linux' + path);
    expect(repo).toContain('--show-keys');
    expect(repo).toContain(code ? 'signed-by=' : 'gpgcheck=1');
    expect(plan.steps.find(s => s.id === 'docker_install')!.command).toContain('[ "$#" -gt 0 ] || exit 0');
    expect(plan.steps.find(s => s.id === 'nginx_install')!.command).toContain('if ! command -v nginx');
    for (const step of plan.steps) {
      expect(step.command).not.toMatch(/curl.+\|\s*(?:ba)?sh|\|\| true|--nogpgcheck/);
      execFileSync('sh', ['-n'], { input: step.command });
      execFileSync('sh', ['-n'], { input: hostSetupStepCommand(step.command) });
    }
  });

  it('拒绝源配置指令、用户名及基础目录注入，系统版本只用于白名单映射', () => {
    const valid = { distro: 'debian' as const, codename: 'bookworm' };
    for (const codename of ['jammy\ntrusted=yes', '$(touch /tmp/x)', "a'b", '']) {
      expect(() => planHostSetup({ ...valid, codename })).toThrow();
    }
    for (const username of ['root', 'deploy\nUser=root', 'x;cmd']) {
      expect(() => planHostSetup({ ...valid, username })).toThrow();
    }
    expect(() => planHostSetup({ ...valid, basePath: '/srv/../../etc' })).toThrow();
    expect(() => planHostSetup({ ...valid, basePath: '/srv/foo\nExecStart=/bin/sh' })).toThrow();
    expect(JSON.stringify(planHostSetup({ distro: 'rocky', versionId: '$(bad)' }))).not.toContain('$(bad)');
    expect(() => parseOsReleaseOutput('NAME=fake\nFK_OS_DONE')).toThrow();
  });

  it('部署账号运行代理，已有站点、系统二进制与管理员配置均保留', () => {
    const plan = planHostSetup({ distro: 'debian', codename: 'bookworm', username: 'alice', basePath: '/home/alice/website' });
    const config = plan.steps.find(s => s.id === 'nginx_config')!.command;
    expect(config).toContain('if [ ! -e "$prefix/nginx.conf" ]');
    expect(config).toContain("runuser -u 'alice'");
    const enable = plan.steps.find(s => s.id === 'nginx_enable')!.command;
    expect(enable).toContain('User=alice');
    expect(enable).toContain('/home/alice/website/.forgekit-nginx/');
    expect(enable).toContain('NoNewPrivileges=true');
    const verify = plan.steps.find(s => s.id === 'nginx_verify')!.command;
    expect(verify).toContain('setfacl -m u:alice:rx');
    expect(verify).not.toContain('setcap cap_net_bind_service=ep /usr/sbin/nginx');
  });
});
