import { stripVTControlCharacters } from 'node:util';
import { StringDecoder } from 'node:string_decoder';
import { redactBuildLog, type DeployTimeouts } from '@forgekit/contracts';
import { phaseNames } from './deploy-execution';
import { SshDeployError } from './ssh-command';

type Stream = 'stdout' | 'stderr';
export type DeployLog = (content: string, stream?: Stream | 'system') => Promise<void>;
type Phase = keyof typeof phaseNames;
const lineLimit = 8192;
const omitted = '[单行日志过长，已截断整行 / Oversized line omitted]\n';

// 只在完整行上脱敏。超长行一直丢弃到换行，避免在截断位置泄露半个秘密。
class RemoteLines {
  private decoder = new StringDecoder('utf8');
  private pending = '';
  private overflow = false;
  private privateKey = false;

  *decode(bytes?: Buffer): Generator<string> {
    const text = bytes ? this.decoder.write(bytes) : this.decoder.end();
    const parts = text.split('\n');
    for (const [i, part] of parts.entries()) {
      if (!this.overflow) {
        this.pending += part;
        this.overflow = Buffer.byteLength(this.pending) > lineLimit;
      }
      if (bytes && i === parts.length - 1) break;
      if (!bytes && !this.pending && !this.overflow) break;
      const line = stripVTControlCharacters(this.pending).replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
      if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(line)) this.privateKey = true;
      yield this.overflow ? omitted : this.privateKey ? '[REDACTED]\n' : line + '\n';
      if (/-----END [A-Z ]*PRIVATE KEY-----/.test(line)) this.privateKey = false;
      this.pending = '';
      this.overflow = false;
    }
  }
}

// 只接收固定远端程序生成的帧。日志以 Base64 封装，不能伪造阶段或最终结果。
// SSH 自身的 stderr（含路径等）仅交给连接诊断，永不入库。
export class DeployOutput {
  private phase?: Phase;
  private started = Date.now();
  private last = this.started;
  private readonly lines = { stdout: new RemoteLines(), stderr: new RemoteLines() };
  private readonly tail: { stream: Stream; line: string }[] = [];
  private bytes = 0;
  private writes = 0;
  private truncated = false;
  private result = '';
  private heartbeat?: Promise<void>;
  private heartbeatError?: unknown;

  constructor(private readonly log: DeployLog, private readonly timeouts: DeployTimeouts, private readonly secrets: readonly string[],
    private readonly maxBytes = 1024 * 1024) {}

  async consume(input: AsyncIterable<Uint8Array>) {
    const timer = setInterval(() => {
      const key = this.phase;
      const now = Date.now();
      if (!key || this.heartbeat || now - this.last < 20000) return;
      this.last = now;
      this.heartbeat = this.log('[' + key + '] ' + phaseNames[key] + '仍在进行，已用 ' + Math.floor((now - this.started) / 1000) + ' 秒。\n')
        .catch(error => { this.heartbeatError = error; }).finally(() => { this.heartbeat = undefined; });
    }, 1000);
    let pending = '';
    try {
      for await (const chunk of input) {
        const frames = (pending + Buffer.from(chunk).toString('latin1')).split('\n');
        pending = frames.pop()!;
        if (pending.length > 12000) throw new SshDeployError('deploy_remote_result_invalid');
        for (const frame of frames) {
          if (this.heartbeatError) throw this.heartbeatError;
          await this.frame(frame);
        }
      }
      if (pending) throw new SshDeployError('deploy_remote_result_invalid');
    } finally {
      clearInterval(timer);
      await this.heartbeat;
    }
    if (this.heartbeatError) throw this.heartbeatError;
  }

  private async frame(frame: string) {
    if (this.result || frame.length > 12000) throw new SshDeployError('deploy_remote_result_invalid');
    const log = /^FK_LOG:(stdout|stderr):([a-zA-Z0-9+/]+=*)$/.exec(frame);
    if (log) {
      await this.output(log[1] as Stream, Buffer.from(log[2]!, 'base64'));
      return;
    }
    if (frame === 'FK_MIRROR:existing' || frame === 'FK_MIRROR:unknown') {
      await this.log(frame.endsWith('existing') ? 'Docker 已配置镜像加速，保留主机设置。\n' : '无法确认 Docker 镜像加速配置，保留原镜像地址。\n');
      return;
    }
    // 只在明确的阶段或结果边界提交无换行尾部，连接中断时丢弃可能含秘密片段的半行。
    if (!frame.startsWith('FK_PHASE:') && frame !== 'FK_DEPLOYED' && !/^FK_ERROR:[a-z_]+$/.test(frame)) {
      throw new SshDeployError('deploy_remote_result_invalid');
    }
    await this.output('stdout');
    await this.output('stderr');
    if (!frame.startsWith('FK_PHASE:')) {
      this.result = frame;
      this.phase = undefined;
      return;
    }
    const key = frame.slice('FK_PHASE:'.length) as Phase;
    if (!Object.hasOwn(phaseNames, key)) throw new SshDeployError('deploy_remote_result_invalid');
    this.phase = key;
    this.last = this.started = Date.now();
    const seconds = key === 'switch' || key === 'cleanup' ? undefined : this.timeouts[key];
    await this.log('[' + key + '] ' + phaseNames[key] + (seconds ? '，时限 ' + seconds + ' 秒' : '') + '。\n');
  }

  private async output(stream: Stream, bytes?: Buffer) {
    let batch = '', batchBytes = 0;
    // 同一个 SSH 帧中的短行合并入库，限制 SQL 事务数，仍按帧实时刷新。
    for (const raw of this.lines[stream].decode(bytes)) {
      // 排除常见 JSON 凭据及带空格的引号值，再执行与构建日志相同的秘密遮蔽。
      const safe = raw.replace(/((?:password|passwd|token|secret|api[_-]?key|passphrase|authorization)["']?\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'[^']*')/gi, '$1"[REDACTED]"');
      let line = redactBuildLog(safe, this.secrets)
        .replace(/(authorization\s*:\s*(?:basic|bearer)\s+|(?:api[_-]?key|access[_-]?key|passwd|passphrase)\s*[=:]\s*)[^\s,;]+/gi, '$1[REDACTED]')
        .replace(/(\b[a-z][\w+.-]{0,30}:\/\/)[^/\s@]+@/gi, '$1[REDACTED]@');
      if (Buffer.byteLength(line) > lineLimit) line = omitted;
      const length = Buffer.byteLength(line);
      if (!this.truncated && (this.bytes + length > this.maxBytes || this.writes >= 4096)) {
        if (batch) { await this.log(batch, stream); batch = ''; }
        this.truncated = true;
        await this.log('远端日志已达上限，后续输出已截断。部署继续，失败时保留末尾 20 行。\n');
      }
      if (this.truncated) {
        this.tail.push({ stream, line });
        if (this.tail.length > 20) this.tail.shift();
        continue;
      }
      this.last = Date.now();
      this.bytes += length;
      if (batchBytes + length > 16384) {
        await this.log(batch, stream);
        this.writes++;
        batch = '';
        batchBytes = 0;
      }
      batchBytes += length;
      batch += line;
    }
    if (batch) { await this.log(batch, stream); this.writes++; }
  }

  getResult() { return this.result; }
  async failureTail() {
    if (this.tail.length) await this.log('远端失败前的最后输出：\n');
    for (const { line, stream } of this.tail) await this.log(line, stream);
  }
}
