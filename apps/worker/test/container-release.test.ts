import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readlink, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEPLOY_TIMEOUT_DEFAULTS, DeployConfigSchema } from '@forgekit/contracts';
import { checkContainerResult, containerCommand, containerProgram, deployMain } from '../src/container-release';
import { buildMirrors } from '../src/deploy-execution';
import { nginxProxy, nginxSite } from '../src/deploy-proxy';
import { parsePreflight, preflightCommand } from '../src/ssh-preflight';
import { dockerEnv } from '../src/ssh-deployer';
import { domainCommand } from '../src/domain-ssh';
import { domainRemoteProgram } from '../src/domain-remote';

const config = DeployConfigSchema.parse({ healthRetries: 2, healthTimeout: 1 });
const input = { timeouts: DEPLOY_TIMEOUT_DEFAULTS, targetId: randomUUID(), projectId: randomUUID(), basePath: '/srv/forgekit', releaseId: randomUUID(),
  config, domains: [], mode: 'container' as const, rollback: false, operation: randomUUID(), prune: [] };

describe('动态发布命令边界', () => {
  it('只接收固定探测结果，静态发布无需 Docker', () => {
    expect(preflightCommand('/srv/site', 'static')).not.toContain('docker');
    const command = preflightCommand('/srv/site', 'compose');
    for (const part of ['docker info', 'docker compose version', '"$nginx_test" -p', 'df -Pk']) expect(command).toContain(part);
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
    expect(() => containerCommand({ ...input, proxyListen: '127.0.0.1:8080;include bad' })).toThrow();
    const command = containerCommand({ ...input, proxyListen: '[::1]:18090' });
    const data = command.split("'").at(-2)!;
    expect(JSON.parse(Buffer.from(data, 'base64').toString())).toMatchObject({ proxyListen: '[::1]:18090' });
  });
  it('保留 Docker 原始单行值，拒绝注入新的变量行', () => {
    expect(dockerEnv({ TOKEN: "a'b $4 #" })).toBe("TOKEN=a'b $4 #\n");
    expect(() => dockerEnv({ TOKEN: 'a\nEXTRA=x' })).toThrow('deploy_environment_invalid');
  });
  it.each([
    [null, '127.0.0.1:8080'], ['[::]:18090', '[::1]:18090'], ['0.0.0.0:18091', '127.0.0.1:18091'],
  ])('HTTPS 动态站点仅代理至 Nginx %s，不公开源码', async (proxyListen, dial) => {
    const basePath = await mkdtemp(join(tmpdir(), 'forgekit-caddy-config-'));
    try {
      const upstreamHost = 'fk-' + input.targetId + '.localhost';
      const command = domainCommand({ id: randomUUID(), action: 'verify', basePath, hostname: 'web.example.org',
        tlsMode: 'internal', upstreamHost, proxyListen, siteRoot: '/private-source' });
      const entry = { ...JSON.parse(Buffer.from(command.split("'").at(-2)!, 'base64').toString()), serving: true };
      const program = domainRemoteProgram.split('\ntry:\n    if not root.is_dir()')[0] +
        "\nprint(json.dumps(config(p['entries'], 80, 443)['apps']['http']['servers']['https']['routes'][0]['handle']))";
      const payload = Buffer.from(JSON.stringify({ basePath, entries: { [randomUUID()]: entry } })).toString('base64');
      const result = execFileSync('python3', ['-I', '-c', program, payload], { encoding: 'utf8' });
      expect(JSON.parse(result)).toMatchObject([{ handler: 'reverse_proxy', upstreams: [{ dial }],
        headers: { request: { set: { Host: [upstreamHost], 'X-Forwarded-Host': [entry.hostname] } } } }]);
      expect(result).not.toContain(entry.siteRoot);
    } finally { await rm(basePath, { recursive: true, force: true }); }
  });
});

// 使用真实 Python、tar、文件系统与代理切换程序。只替换 Docker/Nginx CLI 和网络探测。
const doubles = String.raw`
actual = run
binary = '/www/server/nginx/sbin/nginx'
shutil.which = lambda name: None
real_file, real_access = os.path.isfile, os.access
os.path.isfile = lambda path: path == binary if isinstance(path, str) and path.endswith('/nginx') else real_file(path)
os.access = lambda path, mode: path == binary if isinstance(path, str) and path.endswith('/nginx') else real_access(path, mode)
def record(line):
    with (base / 'events').open('a') as writer: writer.write(line + '\n')
def run(args, read=False, upload=False, required=True):
    record(' '.join(args))
    if upload: return actual(args, read, upload, required)
    if 'port' in args: return '127.0.0.1:49501'
    if 'info' in args: return '[]'
    if 'config' in args: return '{"services":{"app":{"build":{"context":"."}},"db":{"image":"postgres:16"},"local":{"image":"local-only","pull_policy":"never"}}}'
    if args[0] == binary and p['fault'] in args and not (base / 'rejected').exists():
        (base / 'rejected').touch()
        raise RuntimeError('fixture')
    return 0
def probe(host, number, path, timeout, expected=None):
    record('probe ' + path + ' ' + host + ' ' + str(number))
    return p['fault'] != ('version' if expected else 'health')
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
      const execute = async (release: string, fault = '', rollback = false, prune: string[] = [], imageRef = '', proxyListen: string | null = null) => {
        await writeFile(join(base, 'events'), '');
        const payload = { ...input, mirrors: buildMirrors({ preset: 'china' }), root, release, mode, fault, rollback, prune, proxyListen, config: { ...config, imageRef },
          site: nginxSite({ ...input, releaseId: release }) };
        const output = execFileSync('python3', ['-I', '-c', containerProgram + nginxProxy.program + doubles + deployMain,
          Buffer.from(JSON.stringify(payload)).toString('base64')], { input: rollback ? '' : archive, encoding: 'utf8' });
        const events = await readFile(join(base, 'events'), 'utf8');
        expect(events + output).not.toContain('private-value');
        const frames = output.trim().split('\n');
        return { output: frames.pop(), events, frames };
      };
      const a = randomUUID(), b = randomUUID();
      const first = await execute(a);
      expect(first.output).toBe('FK_DEPLOYED');
      expect(first.events).toContain(mode === 'container' ? '127.0.0.1::3000' : 'up -d --no-build --pull never');
      expect(first.frames).toEqual(['FK_PHASE:upload', ...(mode === 'compose' ? ['FK_PHASE:pull'] : []),
        'FK_PHASE:build', 'FK_PHASE:start', 'FK_PHASE:health', 'FK_PHASE:switch', 'FK_PHASE:cleanup']);
      const build = first.events.split('\n').find(line => line.includes(' build '));
      expect(build).toContain('--build-arg NPM_CONFIG_REGISTRY=https://registry.npmmirror.com');
      expect(build).toContain('--build-arg DOCKER_HUB_PREFIX=docker.1ms.run/');
      expect(first.events.split('\n').filter(line => !line.includes(' build ')).join()).not.toContain('--build-arg');
      if (mode === 'compose') {
        expect(first.events).toContain('pull db\n');
        const stack = JSON.parse(await readFile(join(root, 'releases', a, '.forgekit-compose.json'), 'utf8'));
        expect(stack.services.db.image).toBe('docker.1ms.run/library/postgres:16');
        expect(stack.services.local.image).toBe('local-only');
        expect(JSON.stringify(stack)).not.toContain('npmmirror.com');
      }
      expect(first.events.indexOf('probe /health')).toBeLessThan(first.events.indexOf('nginx -p'));
      const original = await readFile(site, 'utf8');
      expect(original).toContain('127.0.0.1:49501');
      expect(original).toContain('listen 80 default_server;');
      expect(first.events).toContain('probe /.__forgekit_release 127.0.0.1 80');
      expect(first.events).toContain(`/www/server/nginx/sbin/nginx -p ${base}/.forgekit-nginx/ -c nginx.conf -s reload`);
      for (const fault of ['health', '-t', 'reload', 'version']) {
        await rm(join(base, 'rejected'), { force: true });
        const failed = await execute(b, fault, false, [], '', '127.0.0.1:18090');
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
      await mkdir(join(base, '.forgekit-caddy'));
      await writeFile(join(base, '.forgekit-caddy/settings.json'), '{}');
      const success = await execute(b);
      expect(await readFile(site, 'utf8')).toContain('listen 127.0.0.1:8080 default_server;');
      expect(success.events).toContain('probe /.__forgekit_release 127.0.0.1 8080');
      expect(success.output).toBe('FK_DEPLOYED');
      expect(success.events.indexOf('stop -t')).toBeGreaterThan(success.events.indexOf('-s reload'));
      const rollback = await execute(a, '', true, [], '', '[::]:18090');
      expect(await readFile(site, 'utf8')).toContain('listen [::]:18090 default_server;');
      expect(rollback.events).toContain('probe /.__forgekit_release ::1 18090');
      expect(rollback.output).toBe('FK_DEPLOYED');
      expect(rollback.events).not.toContain('build');
      expect(await readlink(join(root, 'current'))).toBe('releases/' + a);
      expect((await execute(a, '', true)).events).toContain('start');
      const c = randomUUID(), ref = mode === 'container' ? 'registry.example.org/app:2' : '';
      const third = await execute(c, '', false, [b], ref, '127.0.0.2:18091');
      expect(await readFile(site, 'utf8')).toContain('listen 127.0.0.2:18091 default_server;');
      expect(third.events).toContain('probe /.__forgekit_release 127.0.0.2 18091');
      expect(third.events).toContain('probe /health 127.0.0.1 49501');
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
