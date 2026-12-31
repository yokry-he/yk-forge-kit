import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePreflight, preflightCommand } from '../src/ssh-preflight';

describe('专用 Nginx 预检', () => {
  it.each(['匹配', '过期', '不可执行', '缺失'])('校验副本%s时只测试选定二进制和专用配置', async state => {
    const base = await realpath(await mkdtemp(join(tmpdir(), 'forgekit-preflight-')));
    const prefix = join(base, '.forgekit-nginx');
    const binary = join(base, 'nginx'), verifier = join(base, 'verify/nginx');
    try {
      await mkdir(join(prefix, 'sites'), { recursive: true });
      await writeFile(join(prefix, 'nginx.pid'), '123');
      await mkdir(join(base, 'verify'));
      await writeFile(binary, 'current', { mode: 0o700 });
      if (state !== '缺失') await writeFile(verifier, state === '过期' ? 'old' : 'current',
        { mode: state === '不可执行' ? 0o600 : 0o700 });

      // 真实 sh 执行查找与 cmp，拦截 timeout 记录参数，不执行 Docker、Nginx 或进程检查。
      const stubs = `
flock() { :; }
python3() { :; }
df() { echo 'header'; echo 'disk 1 2 999999'; }
timeout() {
  if [ "$2" = docker ]; then return 0; fi
  printf '%s\\n' "$@" > invoked
}
`;
      const command = preflightCommand('/srv/site', 'container')
        .replace("base='/srv/site'", 'base="$PWD"')
        .replace('verify=/usr/local/lib/forgekit/nginx-$(id -u)', 'verify="$base/verify"');
      const output = execFileSync('sh', ['-c', stubs + command], {
        cwd: base, env: { PATH: base + ':/usr/bin:/bin' }, encoding: 'utf8',
      });
      expect(parsePreflight(output)).toEqual({ ok: true, errors: [] });
      expect((await readFile(join(base, 'invoked'), 'utf8')).trim().split('\n')).toEqual([
        '4s', state === '匹配' ? verifier : binary, '-p', prefix + '/', '-c', 'nginx.conf', '-t',
      ]);
    } finally { await rm(base, { recursive: true, force: true }); }
  });
});

it('没有 GNU timeout 时 Python 兜底保持标准输入并以 124 报告超时', async () => {
  const { remoteTimer } = await import('../src/remote-timeout');
  const prefix = 'timeout() { return 127; }\n' + remoteTimer() + '\nexec "$@" ';
  expect(execFileSync('sh', ['-c', prefix + '2s cat'], { encoding: 'utf8', input: 'archive' })).toBe('archive');
  expect(() => execFileSync('sh', ['-c', prefix + '0s sleep 8'])).toThrow(expect.objectContaining({ status: 124 }));
});
