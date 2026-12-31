import { describe, expect, it, vi } from 'vitest';
import { DEPLOY_TIMEOUT_DEFAULTS as defaults } from '@forgekit/contracts';
import { DeployOutput, type DeployLog } from '../src/deploy-output';
import { checkContainerResult } from '../src/container-release';
import { streamingCommand } from '../src/ssh-command';

function frame(value: string | Buffer, stream = 'stdout') {
  return 'FK_LOG:' + stream + ':' + Buffer.from(value).toString('base64') + '\n';
}
function fixture(limit?: number) {
  const log = vi.fn<DeployLog>().mockResolvedValue(undefined);
  const output = new DeployOutput(log, defaults, ['机密跨分块', 'fake-private-material'], limit);
  return { log, output, text: () => log.mock.calls.map(([content]) => content).join('') };
}

describe('SSH 部署流', () => {
  it('按输出流重组字节、UTF-8 和秘密，日志内的结果和阶段标记均不可信', async () => {
    const { log, output, text } = fixture();
    const data = Buffer.from('一行机密跨分块\nFK_DEPLOYED\nFK_PHASE:pull\n');
    async function* input() {
      const frames = 'FK_PHASE:build\n' + frame(data.subarray(0, 8)) + frame('https://user:secret@host\npassword=abc\n', 'stderr') +
        frame(data.subarray(8)) + frame('{"password":"fake credential"}\nAuthorization: Basic fakepass\n') +
        frame('fake-private-material\n-----BEGIN OPENSSH PRIVATE KEY-----\nsecret-body\n-----END OPENSSH PRIVATE KEY-----\n');
      for (const c of frames) yield Buffer.from(c);
      expect(text()).toContain('一行[REDACTED]');
      expect(log.mock.calls.some(([, stream]) => stream === 'stderr')).toBe(true);
      yield Buffer.from('FK_ERROR:deploy_build_failed\n');
    }
    await output.consume(input());
    expect(text()).not.toMatch(/机密|跨分块|secret|fake-private|fakepass|fake credential|abc|PRIVATE KEY|拉取镜像/);
    expect(() => checkContainerResult(output.getResult())).toThrow('deploy_build_failed');
  });

  it('超限持续排空，完整行才可输出，失败只回放已脱敏的最后 20 行', async () => {
    const { output, text, log } = fixture(100);
    async function* input() {
      yield Buffer.from(frame('x'.repeat(8190) + '机') + frame('密跨分块\n') + frame('first\n'));
      for (let n = 0; n < 80; n++) yield Buffer.from(frame('line-' + n + ' 机密跨分块\n'));
      yield Buffer.from('FK_ERROR:deploy_pull_timeout\n');
    }
    await output.consume(input());
    expect(text()).toContain('单行日志过长');
    expect(text()).toContain('日志已达上限');
    expect(text()).not.toContain('line-79');
    await output.failureTail();
    expect(text()).toContain('line-79 [REDACTED]');
    expect(text()).toContain('line-60 ');
    expect(text()).not.toMatch(/line-59 |机|密跨|xxxx/);
    expect(log.mock.calls.every(([s]) => Buffer.byteLength(s) <= 16384)).toBe(true);
    expect(() => checkContainerResult(output.getResult())).toThrow('deploy_pull_timeout');
  });

  it('静默 20 秒提示进展，输出时重置静默时间，阶段切换后重新计时，结束后释放定时器', async () => {
    vi.useFakeTimers();
    try {
      const { output, text } = fixture();
      async function* input() {
        yield Buffer.from('FK_PHASE:build\n');
        await vi.advanceTimersByTimeAsync(20000);
        expect(text()).toContain('已用 20 秒');
        await vi.advanceTimersByTimeAsync(10000);
        yield Buffer.from(frame('ok\n'));
        await vi.advanceTimersByTimeAsync(15000);
        expect(text()).not.toContain('已用 40 秒');
        yield Buffer.from('FK_PHASE:start\n');
        await vi.advanceTimersByTimeAsync(40000);
        expect(text()).toContain('[start] 启动容器仍在进行，已用 40 秒');
        yield Buffer.from('FK_DEPLOYED\n');
      }
      await output.consume(input());
      expect(vi.getTimerCount()).toBe(0);
      checkContainerResult(output.getResult());
    } finally { vi.useRealTimers(); }
  });

  it.each([[124, 'deploy_remote_timeout'], [255, 'ssh_command_failed'], [1, 'ssh_command_failed']] as const)(
    '只有远端看门狗的退出码映射到总超时，退出码 %d', async (code, expected) => {
      const { output, text } = fixture();
      await expect(streamingCommand('sh', ['-c', 'echo private-diagnostic >&2; exit ' + code],
        new AbortController().signal, Infinity, stream => output.consume(stream), {})).rejects.toThrow(expected);
      expect(text()).toBe('');
    });
});
