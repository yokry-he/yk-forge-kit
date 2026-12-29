import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readlink, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DeployConfigSchema } from '@forgekit/contracts';
import { checkContainerResult, containerCommand, containerProgram, deployMain } from '../src/container-release';
import { nginxProxy, nginxSite } from '../src/deploy-proxy';
import { parsePreflight, preflightCommand } from '../src/ssh-preflight';
import { dockerEnv } from '../src/ssh-deployer';
import { domainRemoteProgram } from '../src/domain-remote';

const config = DeployConfigSchema.parse({ healthRetries: 2, healthTimeout: 1 });
const input = { targetId: randomUUID(), projectId: randomUUID(), basePath: '/srv/forgekit', releaseId: randomUUID(),
  config, domains: [], mode: 'container' as const, rollback: false, operation: randomUUID(), prune: [] };

describe('动态发布命令边界', () => {
  it('只接收固定探测结果，静态发布无需 Docker', () => {
    expect(preflightCommand('/srv/site', 'static')).not.toContain('docker');
    const command = preflightCommand('/srv/site', 'compose');
    for (const part of ['docker info', 'docker compose version', 'nginx -p', 'df -Pk']) expect(command).toContain(part);
    expect(parsePreflight('FK_CHECKED\n')).toEqual({ ok: true, errors: [] });
    expect(parsePreflight('preflight_disk\npreflight_nginx\nFK_CHECKED\n')).toEqual({ ok: false, errors: ['preflight_disk', 'preflight_nginx'] });
    for (const raw of ['', 'private key\nFK_CHECKED', 'preflight_disk']) expect(() => parsePreflight(raw)).toThrow('deploy_remote_result_invalid');
    expect(() => checkContainerResult('FK_ERROR:raw secret')).toThrow('deploy_remote_result_invalid');
    expect(() => checkContainerResult('FK_ERROR:deploy_health_failed')).toThrow('deploy_health_failed');
  });
  it('Nginx 仅接受验证后的域名与路径，分流保留 API 原始前缀', () => {
    expect(nginxSite(input)).toContain('default_server');
    const split = nginxSite({ ...input, domains: ['web.example.org'], config: { ...config, frontendService: 'web', proxyPrefix: '/v1/api' } });
    expect(split).not.toContain('default_server');
    for (const part of ['server_name web.example.org', 'location = /v1/api ', 'location ^~ /v1/api/', '@BACKEND@;', '@FRONTEND@;']) expect(split).toContain(part);
    expect(nginxSite({ ...input, config: { ...config, staticDir: 'public' } })).toContain('/public; disable_symlinks on');
    expect(() => nginxSite({ ...input, domains: ['example.org; return 200'] })).toThrow();
    expect(() => containerCommand({ ...input, prune: ['../'] })).toThrow();
    expect(() => containerCommand({ ...input, config: { ...config, imageRef: '--privileged' } })).toThrow();
    expect(containerCommand(input)).toContain('flock -w 10');
  });
  it('保留 Docker 原始单行值，拒绝注入新的变量行', () => {
    expect(dockerEnv({ TOKEN: "a'b $4 #" })).toBe("TOKEN=a'b $4 #\n");
    expect(() => dockerEnv({ TOKEN: 'a\nEXTRA=x' })).toThrow('deploy_environment_invalid');
  });
  it('HTTPS 动态站点仅代理至 Nginx，不公开源码', async () => {
    const basePath = await mkdtemp(join(tmpdir(), 'forgekit-caddy-config-'));
    try {
      const upstreamHost = 'fk-' + input.targetId + '.localhost';
      const entry = { hostname: 'web.example.org', tlsMode: 'internal', serving: true, upstreamHost, siteRoot: '/private-source' };
      const program = domainRemoteProgram.split('\ntry:\n    if not root.is_dir()')[0] +
        "\nprint(json.dumps(config(p['entries'], 80, 443)['apps']['http']['servers']['https']['routes'][0]['handle']))";
      const payload = Buffer.from(JSON.stringify({ basePath, entries: { [randomUUID()]: entry } })).toString('base64');
      const result = execFileSync('python3', ['-I', '-c', program, payload], { encoding: 'utf8' });
      expect(JSON.parse(result)).toMatchObject([{ handler: 'reverse_proxy', upstreams: [{ dial: '127.0.0.1:8080' }],
        headers: { request: { set: { Host: [upstreamHost], 'X-Forwarded-Host': [entry.hostname] } } } }]);
      expect(result).not.toContain(entry.siteRoot);
    } finally { await rm(basePath, { recursive: true, force: true }); }
  });
});

// 使用真实 Python、tar、文件系统与代理切换程序。只替换 Docker/Nginx CLI 和网络探测。
const doubles = String.raw`
actual = run
def record(line):
    with (base / 'events').open('a') as writer: writer.write(line + '\n')
def run(args, read=False, upload=False, required=True):
    record(' '.join(args))
    if upload: return actual(args, read, upload, required)
    if 'port' in args: return '127.0.0.1:49501'
    if 'config' in args: return '{"services":{"app":{"build":{"context":"."}}}}'
    if args[0] == 'nginx' and p['fault'] in args and not (base / 'rejected').exists():
        (base / 'rejected').touch()
        raise RuntimeError('fixture')
    return 0
def probe(number, path, timeout, expected=None):
    record('probe ' + path)
    return p['fault'] != 'health'
time.sleep = lambda seconds: None
`;

describe.each(['container', 'compose'])('%s 候选版本切换', mode => {
  it('先探活再重载，失败保留旧实例，回滚不重建，清理只处理过期版本', async () => {
    const base = await mkdtemp(join(tmpdir(), 'forgekit-switch-'));
    const root = join(base, 'target'), sites = join(base, '.forgekit-nginx/sites'), source = join(base, 'source');
    const site = join(sites, input.targetId + '.conf');
    try {
      await Promise.all([mkdir(root), mkdir(sites, { recursive: true }), mkdir(source)]);
      await writeFile(join(source, '.forgekit-env'), 'TOKEN=private-value\n');
      await writeFile(join(source, 'Dockerfile'), 'FROM scratch');
      const archive = execFileSync('tar', ['-cf', '-', '-C', source, '.']);
      const execute = async (release: string, fault = '', rollback = false, prune: string[] = [], imageRef = '') => {
        await writeFile(join(base, 'events'), '');
        const payload = { ...input, root, release, mode, fault, rollback, prune, config: { ...config, imageRef },
          site: nginxSite({ ...input, releaseId: release }) };
        const output = execFileSync('python3', ['-I', '-c', containerProgram + nginxProxy.program + doubles + deployMain,
          Buffer.from(JSON.stringify(payload)).toString('base64')], { input: rollback ? '' : archive, encoding: 'utf8' });
        const events = await readFile(join(base, 'events'), 'utf8');
        expect(events + output).not.toContain('private-value');
        return { output: output.trim(), events };
      };
      const a = randomUUID(), b = randomUUID();
      const first = await execute(a);
      expect(first.output).toBe('FK_DEPLOYED');
      expect(first.events).toContain(mode === 'container' ? '127.0.0.1::3000' : 'up -d --build');
      expect(first.events.indexOf('probe /health')).toBeLessThan(first.events.indexOf('nginx -p'));
      const original = await readFile(site, 'utf8');
      expect(original).toContain('127.0.0.1:49501');
      for (const fault of ['health', '-t', 'reload']) {
        await rm(join(base, 'rejected'), { force: true });
        const failed = await execute(b, fault);
        expect(failed.output).toBe(fault === 'health' ? 'FK_ERROR:deploy_health_failed' : 'FK_ERROR:deploy_proxy_failed');
        expect(await readFile(site, 'utf8')).toEqual(original);
        expect(await readlink(join(root, 'current'))).toBe('releases/' + a);
        expect(failed.events).not.toContain('fk-' + a);
        if (fault === 'health') {
          expect(failed.events.match(/probe \/health/g)).toHaveLength(2);
          expect(failed.events).not.toContain('nginx -p');
        }
        expect(failed.events).toContain(mode === 'container' ? 'docker rm -f' : 'down --rmi');
      }
      const success = await execute(b);
      expect(success.output).toBe('FK_DEPLOYED');
      expect(success.events.indexOf('stop -t')).toBeGreaterThan(success.events.indexOf('-s reload'));
      const rollback = await execute(a, '', true);
      expect(rollback.output).toBe('FK_DEPLOYED');
      expect(rollback.events).not.toContain('build');
      expect(await readlink(join(root, 'current'))).toBe('releases/' + a);
      expect((await execute(a, '', true)).events).toContain('start');
      const c = randomUUID(), ref = mode === 'container' ? 'registry.example.org/app:2' : '';
      const third = await execute(c, '', false, [b], ref);
      expect(third.output).toBe('FK_DEPLOYED');
      if (ref) {
        expect(third.events).toContain('docker pull ' + ref);
        expect(third.events).toContain('docker tag ' + ref + ' forgekit:' + c);
        expect(third.events).not.toContain('docker build');
      }
      await expect(readFile(join(root, 'environments', b, '.env'))).rejects.toMatchObject({ code: 'ENOENT' });
      expect(await readFile(join(root, 'environments', a, '.env'), 'utf8')).toContain('TOKEN=');
    } finally { await rm(base, { recursive: true, force: true }); }
  }, 15000);
});
