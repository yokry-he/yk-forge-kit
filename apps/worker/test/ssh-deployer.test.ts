import { DeployConfigSchema } from '@forgekit/contracts';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalFsArtifactStore } from '@forgekit/artifact-store';
import { encryptDeployKey, type DeploymentRow, type DeployTargetRow } from '@forgekit/db';
import { SshStaticDeployer } from '../src/ssh-deployer';
import * as command from '../src/ssh-command';
const actual = command.boundedCommand;
afterEach(() => vi.restoreAllMocks());
describe('static SSH adapter preparation', () => {
  it.each([0o022, 0o077])('normalizes site permissions under umask %i, isolates credentials, and cleans up on failure', async (umask) => {
    const work = await mkdtemp(join(tmpdir(), 'b12-adapter-test-')), id = randomUUID(), key = randomBytes(32);
    const previousUmask = process.umask(umask);
    const signal = new AbortController().signal, appSecret = 'b14-ssh-adapter-secret';
    let privateDirectory = '';
    try {
      const keyPath = join(work, 'key'); execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', keyPath]);
      const text = await readFile(keyPath, 'utf8');
      const source = join(work, 'source'); await mkdir(source); await writeFile(join(source, 'index.html'), '<html>valid</html>');
      await mkdir(join(source, 'assets/nested'), { recursive: true });
      await writeFile(join(source, 'assets/nested/app.js'), 'window.fixture=true');
      const store = new LocalFsArtifactStore(join(work, 'artifacts')), artifact = await store.put(id, source, signal);
      const now = new Date();
      const target: DeployTargetRow = { id, projectId: id, kind: 'ssh', name: 'test', host: 'example.com', port: 22, username: 'deploy',
        hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site', retention: 5, proxyListen: null, disabledAt: null, currentReleaseId: null,
        encryptedPrivateKey: encryptDeployKey(text, key, id, id), createdBy: id, createdAt: now, updatedAt: now };
      const job: DeploymentRow = { id, projectId: id, buildId: id, environmentId: id, deployTargetId: id, status: 'running', action: 'deploy',
        releaseId: id, rollbackOf: null, triggeredBy: id, retained: false, errorMessage: null, startedAt: now, finishedAt: null, createdAt: now, updatedAt: now };
      const log = vi.fn().mockResolvedValue(undefined);
      const ssh = vi.spyOn(command, 'boundedCommand').mockImplementation(async (program, args, abort, input) => {
        if (program !== 'ssh') return actual(program, args, abort, input);
        const identity = args[args.indexOf('-i') + 1]!; privateDirectory = dirname(identity);
        expect((await stat(privateDirectory)).mode & 0o777).toBe(0o700);
        expect((await stat(identity)).mode & 0o777).toBe(0o600);
        expect((await stat(join(privateDirectory, 'known_hosts'))).mode & 0o777).toBe(0o600);
        expect(await readFile(identity, 'utf8')).toBe(text);
        expect(args.join(' ')).not.toContain(appSecret);
        expect((await stat(input!)).mode & 0o777).toBe(0o600);
        const archived = execFileSync('tar', ['-tf', input!], { encoding: 'utf8' });
        expect(archived).toContain('./index.html'); expect(archived).not.toContain('identity'); expect(archived).not.toContain('known_hosts');
        const extracted = join(work, 'extracted');
        // 与 releaseScript 一致，在 umask 022 下创建暂存目录。BSD tar 会保留已存在目录的权限。
        expect((await stat(join(privateDirectory, 'site'))).mode & 0o777).toBe(0o755);
        execFileSync('sh', ['-c', 'umask 022; mkdir "$2" && exec tar -xf "$1" -C "$2" --no-same-owner --no-same-permissions', 'sh', input!, extracted]);
        expect((await stat(join(extracted, '.forgekit-env'))).mode & 0o777).toBe(0o600);
        expect(await readFile(join(extracted, '.forgekit-env'), 'utf8')).toBe("APP_TOKEN='" + appSecret + "'\n");
        for (const path of ['', 'assets', 'assets/nested']) expect((await stat(join(extracted, path))).mode & 0o777).toBe(0o755);
        for (const path of ['index.html', 'assets/nested/app.js']) expect((await stat(join(extracted, path))).mode & 0o777).toBe(0o644);
        throw new command.SshDeployError('ssh_host_key_mismatch');
      });
      const deployer = new SshStaticDeployer(store, key);
      await expect(deployer.run(job, target, artifact, [], log, signal, { APP_TOKEN: appSecret })).rejects.toThrow('ssh_host_key_mismatch');
      expect(privateDirectory).not.toBe(''); await expect(stat(privateDirectory)).rejects.toThrow();
      expect(JSON.stringify(log.mock.calls)).not.toContain(text); expect(JSON.stringify(log.mock.calls)).not.toContain(appSecret);
      ssh.mockClear();
      await expect(deployer.run(job, target, { key: artifact.key, sha256: '0'.repeat(64) }, [], log, signal)).rejects.toThrow('artifact_integrity_failed');
      expect(ssh.mock.calls.some(([program]) => program === 'ssh')).toBe(false);
    } finally { process.umask(previousUmask); await rm(work, { recursive: true, force: true }); }
  });
});

describe('在已校验的私有发布副本中补全文件', () => {
  it('生成分离上下文，保留自有 Dockerfile 和 Nginx 配置，拒绝不匹配模式', async () => {
    const { prepareDeployFiles } = await import('../src/ssh-deployer');
    const dir = await mkdtemp(join(tmpdir(), 'deploy-source-'));
    try {
      await mkdir(join(dir, 'web'));
      await mkdir(join(dir, 'api'));
      await writeFile(join(dir, 'api/Dockerfile'), 'FROM scratch');
      await writeFile(join(dir, 'api/go.mod'), 'module example.com/app');
      await writeFile(join(dir, 'web/package.json'), '{"dependencies":{"vue":"3"}}');
      await writeFile(join(dir, 'web/nginx.conf'), 'custom');
      const signal = new AbortController().signal;
      await expect(prepareDeployFiles(dir, 'container', 'compose.yaml', signal)).rejects.toThrow('deploy_artifact_invalid');
      await expect(prepareDeployFiles(dir, 'compose', 'custom.yml', signal)).rejects.toThrow('deploy_artifact_invalid');
      await prepareDeployFiles(dir, 'compose', 'compose.yaml', signal);
      expect(await readFile(join(dir, 'api/Dockerfile'), 'utf8')).toBe('FROM scratch');
      expect(await readFile(join(dir, 'web/nginx.conf'), 'utf8')).toBe('custom');
      expect(await readFile(join(dir, 'web/Dockerfile'), 'utf8')).toContain('library/nginx:');
      expect(await readFile(join(dir, 'web/.dockerignore'), 'utf8')).toContain('.env');
      expect(await readFile(join(dir, 'compose.yaml'), 'utf8')).toContain('context: ./api');
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});

it('动态目标沿用固定主机公钥和私有归档，经日志通道返回经过脱敏的行与独立的失败结果', async () => {
  const id = randomUUID(), encryption = randomBytes(32);
  const now = new Date(), secret = 'sample-runtime-token', privateBody = randomBytes(48).toString('base64');
  const identity = '-----BEGIN OPENSSH PRIVATE KEY-----\n' + privateBody + '\n-----END OPENSSH PRIVATE KEY-----\n';
  const target: DeployTargetRow = { id, projectId: id, kind: 'ssh', name: 'test', host: 'example.com', port: 22,
    mode: 'container', config: null, username: 'deploy', hostKey: 'ssh-ed25519 AAAA', basePath: '/srv/site', retention: 5, proxyListen: null,
    timeouts: { pull: 480 }, mirrors: { preset: 'china' }, disabledAt: null, currentReleaseId: null,
    cloudProvider: null, cloudAccountId: null, cloudRegion: null, cloudInstanceId: null,
    encryptedPrivateKey: encryptDeployKey(identity, encryption, id, id), createdBy: id, createdAt: now, updatedAt: now };
  const job: DeploymentRow = { id, projectId: id, buildId: id, environmentId: id, deployTargetId: id,
    mode: 'container', config: { ...DeployConfigSchema.parse({}), imageRef: 'nginx:alpine' },
    status: 'running', action: 'deploy', releaseId: id, rollbackOf: null, triggeredBy: id, retained: false, errorMessage: null,
    deadlineAt: null, startedAt: now, finishedAt: null, createdAt: now, updatedAt: now };
  vi.spyOn(command, 'boundedCommand').mockImplementation(async (program, args, signal, inputFile) => {
    if (program === 'ssh-keygen') return '';
    if (program === 'ssh') return 'FK_CHECKED\n';
    return actual(program, args, signal, inputFile);
  });
  let work = '';
  vi.spyOn(command, 'streamingCommand').mockImplementation(async (program, args, _signal, _limit, consume, deploy) => {
    expect(program).toBe('ssh');
    expect(args).toContain('StrictHostKeyChecking=yes');
    expect(args.join()).not.toContain(secret);
    expect(args.join()).not.toContain(privateBody);
    work = dirname(deploy!.archive!);
    expect((await stat(deploy!.archive!)).mode & 0o777).toBe(0o600);
    const message = Buffer.from('pull ' + privateBody + ' ' + secret + '\nFK_DEPLOYED\n').toString('base64');
    await consume((async function* () {
      yield Buffer.from('FK_PHASE:pull\nFK_LOG:stderr:' + message + '\nFK_ERROR:deploy_pull_timeout\n');
    })());
  });
  const log = vi.fn().mockResolvedValue(undefined);
  const deployer = new SshStaticDeployer({ list: vi.fn(), open: vi.fn() }, encryption);
  await expect(deployer.run(job, target, { key: id, sha256: 'a'.repeat(64) }, [], log,
    new AbortController().signal, { TOKEN: secret })).rejects.toThrow('deploy_pull_timeout');
  expect(log).toHaveBeenCalledWith('pull [REDACTED] [REDACTED]\nFK_DEPLOYED\n', 'stderr');
  expect(JSON.stringify(log.mock.calls)).toContain('480 秒');
  expect(work).not.toBe('');
  await expect(stat(work)).rejects.toMatchObject({ code: 'ENOENT' });
});
