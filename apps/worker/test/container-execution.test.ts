import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { describe, expect, it } from 'vitest';
import { DEPLOY_TIMEOUT_DEFAULTS as defaults, DeployConfigSchema } from '@forgekit/contracts';
import { containerCommand, containerProgram, deployMain } from '../src/container-release';
import { buildMirrors, jobBudgetMs, remoteSeconds } from '../src/deploy-execution';
import { DeployOutput } from '../src/deploy-output';
import { streamingCommand } from '../src/ssh-command';

const input = { operation: randomUUID(), targetId: randomUUID(), projectId: randomUUID(), releaseId: randomUUID(),
  basePath: '/srv/site', mode: 'container' as const, rollback: false, prune: [], domains: [], config: DeployConfigSchema.parse({}) };
const payload = (root: string) => ({ ...input, root, release: input.releaseId, mirrors: buildMirrors(), timeouts: defaults });
const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64');

describe('远端阶段协议', () => {
  it('远端截止时间和 Worker 预算来自同一组参数，回滚无需上传、拉取和构建', () => {
    for (const rollback of [false, true]) {
      const timeouts = { ...defaults, build: 7200 };
      const remote = remoteSeconds(timeouts, rollback);
      expect(remote).toBe(rollback ? 420 : 8520);
      expect(containerCommand({ ...input, rollback, timeouts })).toContain(remote + 's flock');
      expect(jobBudgetMs(timeouts, rollback)).toBeGreaterThan(remote * 1000);
    }
  });
  it('构建参数按需注入，国内预设和自定义地址均不传递运行环境', () => {
    expect(buildMirrors()).toEqual({ args: {}, prefix: '' });
    expect(buildMirrors({ preset: 'disabled' })).toEqual(buildMirrors());
    expect(buildMirrors({ preset: 'china' })).toMatchObject({ args: {
      GOPROXY: 'https://goproxy.cn,direct', PIP_INDEX_URL: 'https://pypi.tuna.tsinghua.edu.cn/simple',
      NPM_CONFIG_REGISTRY: 'https://registry.npmmirror.com', PNPM_CONFIG_REGISTRY: 'https://registry.npmmirror.com',
      YARN_REGISTRY: 'https://registry.npmmirror.com', YARN_NPM_REGISTRY_SERVER: 'https://registry.npmmirror.com',
      COREPACK_NPM_REGISTRY: 'https://registry.npmmirror.com',
      APK_MIRROR: 'https://mirrors.aliyun.com/alpine', APT_MIRROR: 'https://mirrors.aliyun.com',
    } });
    expect(buildMirrors({ preset: 'custom', urls: { pip: 'https://cache.example/simple' } }))
      .toEqual({ args: { PIP_INDEX_URL: 'https://cache.example/simple' }, prefix: '' });
    expect(() => buildMirrors({ preset: 'custom', urls: { npm: 'https://cache.example;foo' } })).toThrow();
  });
  it.each(['["https://docker.1ms.run"]', '[]', 'bad'])('只读查询 daemon，保留非 Hub 引用及缓存 %s', current => {
    const data = { ...payload('/tmp/unused'), current, mirrors: buildMirrors({ preset: 'china' }) };
    const program = containerProgram + String.raw`
def run(args, read):
    assert args == ['docker', 'info', '--format', '{{json .RegistryConfig.Mirrors}}']
    return p['current']
flags, prefix = mirror_settings()
refs = ['redis:7.0', 'docker.io/team/app:v1', 'ghcr.io/team/app:1', 'localhost:5000/a']
print(json.dumps([flags, [mirror_image(ref, prefix) for ref in refs]]))
`;
    const stdout = execFileSync('python3', ['-I', '-c', program, encoded(data)], { encoding: 'utf8' }).trim().split('\n');
    const [flags, refs] = JSON.parse(stdout.pop()!);
    expect(flags).toContain('GOPROXY=https://goproxy.cn,direct');
    expect(refs.slice(-2)).toEqual(['ghcr.io/team/app:1', 'localhost:5000/a']);
    if (current === '[]') {
      expect(flags).toContain('DOCKER_HUB_PREFIX=docker.1ms.run/');
      expect(refs.slice(0, 2)).toEqual(['docker.1ms.run/library/redis:7.0', 'docker.1ms.run/team/app:v1']);
    } else {
      expect(stdout).toEqual([current === 'bad' ? 'FK_MIRROR:unknown' : 'FK_MIRROR:existing']);
      expect(refs[0]).toBe('redis:7.0');
      expect(flags.join()).not.toContain('DOCKER_HUB_PREFIX');
    }
  });

  it('真实 tar 和 Python 流式输出，子进程超时会杀死忽略 TERM 的孙进程，并只清理候选', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fk-remote-'));
    try {
      const old = randomUUID(), archive = join(root, 'source.tar');
      await mkdir(join(root, 'releases', old), { recursive: true });
      await symlink('releases/' + old, join(root, 'current'));
      await writeFile(join(root, '.forgekit-env'), 'TOKEN=fake-fixture\n');
      execFileSync('tar', ['-cf', archive, '-C', root, '.forgekit-env']);
      // 用独立进程和本地文件替代所有 Docker 命令。直接缩短 Python 定时器，线上输入仍受契约约束。
      const data = { ...payload(root), timeouts: { ...defaults, build: 0.65 } };
      const program = containerProgram + String.raw`
actual = run
def run(args, read=False, upload=False, required=True):
    if upload: return actual(args, read, upload, required)
    if 'build' in args:
        script = """import os, time, sys, signal
if os.fork() == 0:
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    print('grandchild ready', flush=True)
    time.sleep(1.2)
    open(sys.argv[1], 'w').close()
else:
    print('fake-fixture', file=sys.stderr, flush=True)
    time.sleep(10)
"""
        return actual([sys.executable, '-c', script, str(root / 'leaked')])
    assert 'fk-' + current() not in args
    return 0
` + deployMain;
      const logs: string[] = [];
      const output = new DeployOutput(async (s, stream) => { logs.push(stream + ':' + s); }, defaults, ['fake-fixture']);
      await streamingCommand('python3', ['-I', '-c', program, encoded(data)], new AbortController().signal,
        Infinity, stream => output.consume(stream), { archive });
      expect(output.getResult()).toBe('FK_ERROR:deploy_build_timeout');
      expect(logs.join()).toContain('stdout:grandchild ready');
      expect(logs.join()).toContain('stderr:[REDACTED]');
      expect(logs.join()).not.toContain('fake-fixture');
      expect(await readlink(join(root, 'current'))).toBe('releases/' + old);
      await expect(readFile(join(root, 'environments', input.releaseId, '.env'))).rejects.toMatchObject({ code: 'ENOENT' });
      await delay(900);
      await expect(readFile(join(root, 'leaked'))).rejects.toMatchObject({ code: 'ENOENT' });
    } finally { await rm(root, { recursive: true, force: true }); }
  }, 15000);
});
