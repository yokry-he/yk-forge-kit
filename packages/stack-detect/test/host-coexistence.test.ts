import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildReverseProxySnippet, detectLuaModule, detectMimeTypesCandidates, hostProbeCommand, hostSetupPlanHash,
  parseHostProbeOutput, planHostSetup,
} from '../src/index.js';

const debian = { distro: 'debian', codename: 'bookworm' } as const;
const probeOutput = (path: string, version: string, listener: string) =>
  `FK_NGINX_PATH=${path}\nFK_NGINX_V=${version}\nFK_PORT80=${listener}\nFK_PROBE_DONE\n`;

describe('只读探测与共存计划', () => {
  it.each([
    ['/usr/sbin/nginx', '', 'nginx', 'system', 'nginx'],
    ['/www/server/nginx/sbin/nginx', 'openresty', 'nginx', 'baota', 'baota'],
    ['/opt/1panel/apps/openresty/nginx', 'openresty', 'nginx', '1panel', '1panel'],
    ['/usr/local/openresty/nginx/sbin/nginx', '', 'nginx', 'openresty', 'openresty'],
    ['/opt/nginx', '--add-module=ngx_http_lua_module', 'nginx', 'openresty', 'openresty'],
    ['/www/server/nginx/sbin/nginx', 'openresty', 'Caddy', 'baota', 'caddy'],
    ['/www/server/nginx/sbin/nginx', '', 'Apache2', 'baota', 'apache'],
    ['/opt/1panel/nginx', '', 'httpd', '1panel', 'apache'],
    ['/srv/bin/nginx', '', 'nginx', 'custom', 'nginx'],
    ['', '', 'docker-proxy', 'none', 'unknown'],
  ])('%s / %s / %s 区分二进制类型与端口占用者', (path, version, process, nginxKind, port80Owner) => {
    const probe = parseHostProbeOutput(probeOutput(path, version, `LISTEN 0 128 *:80 *:* users:(("${process}",pid=42))`));
    expect(probe).toMatchObject({ nginxKind, nginxPath: path || null, nginxV: version, port80Owner, port80InUse: true });
    const plan = planHostSetup({ ...debian, probe });
    expect(plan.coexistence).toMatchObject({ nginxKind, port80Owner, port80InUse: true, suggestedProxyListen: '127.0.0.1:18090' });
    expect(plan.coexistence?.reverseProxySnippet).toContain('proxy_pass http://127.0.0.1:18090;');
    expect(JSON.stringify(plan)).not.toContain('pid=42');
    expect(plan.steps.map(s => s.command).join('\n')).not.toMatch(/nginx\.service|nginx -s|sites-enabled|vhost/);
  });

  it('探针只读，不将 8080 误判为 80，拒绝不完整的结果', () => {
    expect(hostProbeCommand).not.toMatch(/sudo|systemctl|reload|restart|stop| -s /);
    const stub = `ss() { echo "LISTEN 0 128 *:8080 *:*"; }
netstat() { echo "tcp 0 0 0.0.0.0:8080 0.0.0.0:* LISTEN"; }
`;
    const output = execFileSync('sh', ['-c', stub + hostProbeCommand.replace('bin=$(resolve_nginx) || bin=', 'bin=')], { encoding: 'utf8' });
    const probe = parseHostProbeOutput(output);
    expect(probe).toMatchObject({ port80InUse: false, port80Owner: null, nginxKind: 'none' });
    const plan = planHostSetup({ ...debian, probe });
    expect(plan.coexistence).toMatchObject({ port80InUse: false, suggestedProxyListen: null, reverseProxySnippet: null });
    expect(plan.steps.find(step => step.id === 'nginx_install')?.command).toContain('apt-get install');
    for (const incomplete of ['', 'FK_PROBE_DONE', output.replace('FK_PORT80=', ''), output.replace('FK_PROBE_DONE', 'FK_PROBE')]) {
      expect(() => parseHostProbeOutput(incomplete)).toThrow('host_probe_invalid');
    }
  });

  it('自定义非特权端口跳过授权副本，并参与确认摘要', () => {
    const probe = { port80InUse: true };
    const plan = planHostSetup({ ...debian, probe, proxyListen: '[::]:1024' });
    expect(plan.steps.some(s => s.id === 'nginx_verify' || s.command.includes('setcap'))).toBe(false);
    expect(plan.coexistence?.suggestedProxyListen).toBe('[::]:1024');
    expect(plan.coexistence?.reverseProxySnippet).toContain('http://[::1]:1024;');
    expect(hostSetupPlanHash(plan)).not.toBe(hostSetupPlanHash(planHostSetup({ ...debian, probe, proxyListen: '[::]:1025' })));
    const conflict = planHostSetup({ ...debian, probe, proxyListen: '0.0.0.0:80' });
    expect(conflict.coexistence?.reverseProxySnippet).toContain('http://127.0.0.1:18090;');
    const low = planHostSetup({ ...debian, proxyListen: '127.0.0.1:443' });
    expect(low.steps.find(s => s.id === 'nginx_verify')?.command).toContain('-gt 443');
    expect(() => planHostSetup({ ...debian, proxyListen: '127.0.0.1:80; bad' })).toThrow();
  });

  it.each([
    ['0.0.0.0:18090', '127.0.0.1:18090'], ['127.0.0.2:8080', '127.0.0.2:8080'],
    ['[::]:18090', '[::1]:18090'], ['[2001:db8::2]:9080', '[2001:db8::2]:9080'],
  ])('反向代理片段为 %s 生成合法上游', (listen, upstream) => {
    expect(buildReverseProxySnippet(listen)).toContain(`proxy_pass http://${upstream};`);
  });
});

describe('独立 Nginx 配置', () => {
  it('优先编译路径，去重后依次尝试系统、宝塔和 OpenResty', () => {
    const defaults = ['/etc/nginx/mime.types', '/www/server/nginx/conf/mime.types', '/usr/local/openresty/nginx/conf/mime.types'];
    expect(detectMimeTypesCandidates('')).toEqual(defaults);
    expect(detectMimeTypesCandidates('--conf-path=/etc/nginx/nginx.conf')).toEqual(defaults);
    expect(detectMimeTypesCandidates('--prefix=/opt/nginx/ --conf-path=/etc/site/nginx.conf')).toEqual([
      '/etc/site/mime.types', '/opt/nginx/conf/mime.types', ...defaults,
    ]);
    for (const mark of ['openresty/1.25', 'lua_nginx_module', 'ngx_http_lua_module']) expect(detectLuaModule(mark)).toBe(true);
    expect(detectLuaModule('nginx version: nginx/1.20')).toBe(false);
  });

  it.each([true, false])('在临时目录执行真实配置脚本，编译前缀存在为 %s', async withPrefix => {
    const base = await realpath(await mkdtemp(join(tmpdir(), 'forgekit-nginx-')));
    try {
      await mkdir(join(base, 'conf'));
      await mkdir(join(base, 'lib/lua'), { recursive: true });
      await writeFile(join(base, 'conf/mime.types'), '');
      const flags = withPrefix ? `--prefix=${base}` : `--conf-path=${base}/conf/nginx.conf`;
      await writeFile(join(base, 'nginx'), `#!/bin/sh\n[ "$1" = -V ] || exit 1\necho 'openresty ${flags}' >&2\n`, { mode: 0o700 });
      const command = planHostSetup(debian).steps.find(s => s.id === 'nginx_config')!.command;
      // 跳过提权与系统目录准备，只在私有目录中用替身响应 nginx -V。
      const script = command.slice(command.indexOf('runuser -u')).replace("runuser -u 'deploy' -- ", '');
      const run = () => execFileSync('sh', ['-c', script], { env: { base, PATH: base + ':/usr/bin:/bin' } });
      run();
      const path = join(base, '.forgekit-nginx/nginx.conf');
      const config = await readFile(path, 'utf8');
      expect(config).toContain(`include ${base}/conf/mime.types;`);
      if (withPrefix) expect(config).toContain(`lua_package_path '${base}/lib/lua/?.lua;${base}/lib/lua/?/init.lua;;';`);
      else expect(config).not.toMatch(/lua_package_path '(?:\/lib\/lua|\/\.\.\/lualib)/);
      await writeFile(path, '# 保留原配置');
      run();
      expect(await readFile(path, 'utf8')).toBe('# 保留原配置');
    } finally { await rm(base, { recursive: true, force: true }); }
  });
});
