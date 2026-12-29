import { describe, expect, it } from 'vitest';
import { detectDistro, hostSetupStepCommand, parseOsRelease, parseOsReleaseOutput, planHostSetup } from '../src/index.js';

describe('host setup planning', () => {
  it('parses /etc/os-release and classifies distros', () => {
    expect(detectDistro(parseOsRelease('ID=ubuntu\nVERSION_CODENAME=noble\n'))).toBe('ubuntu');
    expect(detectDistro(parseOsRelease('ID=debian\nVERSION_CODENAME=bookworm\n'))).toBe('debian');
    expect(detectDistro(parseOsRelease('ID="rocky"\n'))).toBe('rocky');
    expect(detectDistro(parseOsRelease('ID="opencloudos"\n'))).toBe('opencloudos');
    expect(detectDistro(parseOsRelease('ID="alinux"\n'))).toBe('alinux');
    expect(detectDistro(parseOsRelease('ID=amzn\n'))).toBe('unknown');
  });

  it('plans idempotent apt steps for Ubuntu with a China mirror and no curl|sh', () => {
    const plan = planHostSetup({ distro: 'ubuntu', mirror: 'aliyun', username: 'deploy', codename: 'noble' });
    expect(plan.requiresSudo).toBe(true);
    expect(plan.steps.map(s => s.id)).toContain('docker_install');
    const repo = plan.steps.find(s => s.id === 'docker_repo')!;
    expect(repo.command).toContain('mirrors.aliyun.com/docker-ce/linux/ubuntu');
    expect(repo.command).toContain('noble');
    expect(repo.command).not.toContain('curl "https://get.docker.com" |');
    expect(plan.steps.every(s => !/curl\s+[^ ]+\s*\|\s*(sh|bash)/.test(s.command))).toBe(true);
  });

  it('uses the official repo for mirror=none and EPEL only for RHEL-family', () => {
    const apt = planHostSetup({ distro: 'debian', mirror: 'none', codename: 'bookworm', username: 'deploy' });
    expect(apt.steps.find(s => s.id === 'docker_repo')!.command).toContain('download.docker.com');
    expect(apt.steps.some(s => s.id === 'epel_install')).toBe(false);
    const rocky = planHostSetup({ distro: 'rocky', mirror: 'ustc', username: 'deploy' });
    expect(rocky.steps.find(s => s.id === 'docker_repo')!.command).toContain('mirrors.ustc.edu.cn');
    expect(rocky.steps.some(s => s.id === 'epel_install')).toBe(true);
    const alinux = planHostSetup({ distro: 'alinux', mirror: 'none', username: 'deploy' });
    expect(alinux.steps.some(s => s.id === 'epel_install')).toBe(false);
  });

  it('adds the deploy user to the docker group idempotently', () => {
    const plan = planHostSetup({ distro: 'ubuntu', mirror: 'none', codename: 'jammy', username: 'gitops' });
    const group = plan.steps.find(s => s.id === 'docker_group')!;
    expect(group.command).toContain('gitops');
    expect(group.command).toContain('usermod -aG docker');
  });

  it('shell-escapes sudo wrapping and rejects unknown distros', () => {
    expect(hostSetupStepCommand("echo 'a b'")).toBe("sudo -n -- sh -c 'echo '\\''a b'\\'''");
    const unknown = planHostSetup({ distro: 'unknown' });
    expect(unknown.steps[0]!.id).toBe('unsupported');
    expect(() => planHostSetup({ distro: 'ubuntu', username: 'root; rm -rf /' })).toThrow();
  });

  it('parses the remote os-release command output without executing extra commands', () => {
    const release = parseOsReleaseOutput('ID=ubuntu\nVERSION_CODENAME=noble\nFK_OS_DONE');
    expect(release).toMatchObject({ id: 'ubuntu', codename: 'noble' });
  });
});