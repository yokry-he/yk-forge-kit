import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenException, HttpException, Module, NotFoundException, UnauthorizedException, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DomainLogRepository } from '@forgekit/db';
import type { DomainOperation } from '@forgekit/contracts';
import { DomainStreamsController } from '../src/domain-streams.controller';
import { streamCursor } from '../src/build-streams.controller';
import { DomainStreamsService } from '../src/domain-streams.service';
import { DomainStreamTickets, type DomainStreamIdentity } from '../src/domain-stream-tickets';
import { DomainsService } from '../src/domains.service';
import { ProjectApiGuard } from '../src/project-api.guard';
import { AuthService } from '../src/auth.service';
import { DatabaseService } from '../src/database.service';

const redis = vi.hoisted(() => ({ data: new Map<string, { value: string; expires: number }>() }));
vi.mock('ioredis', () => ({ Redis: class {
  status = 'wait'; on() {} disconnect() {} async connect() { this.status = 'ready'; }
  async set(key: string, value: string, _px: string, ttl: number) { redis.data.set(key, { value, expires: Date.now() + ttl }); }
  async getdel(key: string) { const row = redis.data.get(key); redis.data.delete(key); return row && row.expires > Date.now() ? row.value : null; }
} }));
const projectId = randomUUID(), operationId = randomUUID();
const now = new Date();
const terminal: DomainOperation = { id: operationId, projectId, domainId: randomUUID(), deployTargetId: randomUUID(),
  status: 'succeeded', action: 'verify', errorCode: null, finishedAt: now.toISOString(), createdAt: now.toISOString(), updatedAt: now.toISOString() };
const get = vi.fn(async (_pid: string, _bid: string, _auth: DomainStreamIdentity['auth']): Promise<DomainOperation> => terminal);
const logs = vi.spyOn(DomainLogRepository.prototype, 'listSince');
const high = vi.spyOn(DomainLogRepository.prototype, 'highestSeq');
const auth = { mode: 'oidc' as const, issuer: 'https://issuer.example', subject: 'viewer' };
const identity = (): DomainStreamIdentity => ({ projectId, operationId, auth, expires: Date.now() + 60_000 });
@Module({ controllers: [DomainStreamsController], providers: [DomainStreamsService, DomainStreamTickets, ProjectApiGuard,
  { provide: DomainsService, useValue: { get } }, { provide: DatabaseService, useValue: { db: {} } },
  { provide: AuthService, useValue: { authenticate: async (header?: string) => {
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException();
    return { issuer: auth.issuer, subject: header.slice(7) };
  } } },
] }) class TestApp {}
let app: INestApplication, base: string;
beforeAll(async () => {
  vi.stubEnv('AUTH_MODE', 'oidc'); vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:6379/15');
  vi.stubEnv('OIDC_ISSUER', auth.issuer); vi.stubEnv('OIDC_API_AUDIENCE', 'forgekit-api'); vi.stubEnv('OIDC_JWKS_URL', `${auth.issuer}/jwks`);
  app = await NestFactory.create(TestApp, { logger: false }); await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/api/v1/projects/${projectId}/domain-operations/${operationId}`;
});
afterAll(async () => { await app?.close(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });
beforeEach(() => {
  vi.useRealTimers(); redis.data.clear(); vi.clearAllMocks();
  get.mockImplementation(async (pid, bid, context) => {
    if (pid !== projectId || bid !== operationId || (context.mode === 'oidc' && context.subject === 'outsider')) throw new NotFoundException();
    return terminal;
  });
  logs.mockImplementation(async (_id, seq = 0) => [1, 2, 3].filter(n => n > seq).map(seq => ({ operationId, seq, stream: 'stdout', content: `行${seq}\n`, ts: now })));
  high.mockResolvedValue(3);
});
async function ticket(role = 'viewer') {
  const response = await fetch(`${base}/log-stream-ticket`, { method: 'POST', headers: { authorization: `Bearer ${role}` } });
  expect(response.status).toBe(201); expect(response.headers.get('cache-control')).toBe('no-store');
  return (await response.json() as { ticket: string }).ticket;
}
describe('SSE HTTP endpoint', () => {
  it('ticket needs Bearer; stream needs a one-time bound ticket, never a Bearer query token', async () => {
    expect((await fetch(`${base}/log-stream-ticket`, { method: 'POST' })).status).toBe(401);
    expect((await fetch(`${base}/logs/stream?access_token=secret`)).status).toBe(401);
    const value = await ticket();
    expect(redis.data.keys().next().value).not.toContain(value);
    const response = await fetch(`${base}/logs/stream?ticket=${value}`);
    expect(response.status).toBe(200); expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(response.headers.get('x-accel-buffering')).toBe('no');
    const text = await response.text(); expect(text).not.toContain(value); expect(text).not.toContain('secret');
    expect(text).toContain('event: end'); expect(text).toContain('"lastSeq":3');
    expect((await fetch(`${base}/logs/stream?ticket=${value}`)).status).toBe(401);
  });
  it('reauthorizes membership, rejects cross-build tickets and hides outsiders', async () => {
    expect((await fetch(`${base}/log-stream-ticket`, { method: 'POST', headers: { authorization: 'Bearer outsider' } })).status).toBe(404);
    const value = await ticket(); get.mockRejectedValueOnce(new NotFoundException());
    expect((await fetch(`${base}/logs/stream?ticket=${value}`)).status).toBe(404);
    const other = await ticket(); expect((await fetch(`${base.replace(operationId, randomUUID())}/logs/stream?ticket=${other}`)).status).toBe(401);
  });
  it('Last-Event-ID precedes after and only log events have ids; terminal replay closes', async () => {
    const value = await ticket();
    const response = await fetch(`${base}/logs/stream?ticket=${value}&after=0`, { headers: { 'Last-Event-ID': '2' } });
    const text = await response.text(); expect(text).toContain('id: 3\n'); expect(text).not.toContain('id: 1\n');
    const frames = text.trim().split('\n\n');
    expect(frames.filter(f => f.includes('\nid:'))).toHaveLength(1);
    expect(frames.at(-1)).toContain('event: end'); expect(frames.at(-2)).toContain('event: status');
    const log = frames.find(f => f.startsWith('event: log'))!;
    expect(log).not.toContain('operationId'); expect(log).toContain('\\n');
  });

  it('returns explicit forbidden/unavailable handshake errors without leaking low-level details', async () => {
    const forbidden = await ticket(); get.mockRejectedValueOnce(new ForbiddenException());
    expect((await fetch(`${base}/logs/stream?ticket=${forbidden}`)).status).toBe(403);
    const unavailable = await ticket(); get.mockRejectedValueOnce(new Error('database_password=secret'));
    const response = await fetch(`${base}/logs/stream?ticket=${unavailable}`);
    expect(response.status).toBe(503); expect(await response.text()).not.toContain('secret');
  });
  it('ends an empty terminal snapshot at zero and accepts the after query', async () => {
    high.mockResolvedValue(0); logs.mockResolvedValue([]);
    const response = await fetch(`${base}/logs/stream?ticket=${await ticket()}&after=0`);
    const text = await response.text(); expect(text).not.toContain('event: log'); expect(text).toContain('"lastSeq":0');
  });
  it('redacts request credential metadata before rejecting a handshake', async () => {
    const controller = app.get(DomainStreamsController);
    const req = { headers: {}, url: '/logs/stream?%74icket=private&ticket=private&after=0', originalUrl: '/logs/stream?ticket=private' };
    await expect(controller.stream(projectId, operationId, { ticket: 'private' }, req as Parameters<DomainStreamsController['stream']>[3], new Response().node)).rejects.toMatchObject({ status: 401 });
    expect(req.url).toBe('/logs/stream'); expect(req.originalUrl).not.toContain('private');
  });
  it('OIDC 不接受免票请求，本机免票连接仍按游标回放并校验资源', async () => {
    expect((await fetch(`${base}/logs/stream?after=2`)).status).toBe(401);
    vi.stubEnv('AUTH_MODE', 'local');
    const local = await NestFactory.create(TestApp, { logger: false });
    try {
      await local.listen(0, '127.0.0.1');
      const url = `${await local.getUrl()}/api/v1/projects/${projectId}/domain-operations/${operationId}`;
      const response = await fetch(`${url}/logs/stream?after=2`);
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).toContain('行3');
      expect(body).not.toContain('行2');
      expect(get).toHaveBeenCalledWith(projectId, operationId, { mode: 'local' });
      expect((await fetch(`${url}/log-stream-ticket`, { method: 'POST' })).status).toBe(403);
      expect(redis.data.size).toBe(0);
    } finally { await local.close(); vi.stubEnv('AUTH_MODE', 'oidc'); }
  });
  it('validates decimal uint32 cursors before streaming, including header precedence', async () => {
    for (const input of ['-1', '1.1', '1e2', '4294967296', '', '1&after=2']) {
      expect((await fetch(`${base}/logs/stream?after=${input}`)).status).toBe(400);
    }
    expect((await fetch(`${base}/logs/stream?after=1`, { headers: { 'Last-Event-ID': 'bad' } })).status).toBe(400);
    expect(streamCursor('2', 'bad')).toBe(2); expect(streamCursor(undefined, undefined)).toBe(0);
  });
});
class Response extends EventEmitter {
  headersSent = false; destroyed = false; writableNeedDrain = false;
  frames: string[] = []; block = false;
  writeHead() { this.headersSent = true; } flushHeaders() {}
  write(frame: string) { this.frames.push(frame); this.writableNeedDrain = this.block; return !this.block; }
  end() { this.emit('close'); } destroy() { this.destroyed = true; this.emit('close'); return this; }
  get node() { return this as unknown as ServerResponse; }
}
describe('bounded SSE pump', () => {
  it('replays more than 500 chunks and excludes post-terminal append from captured H', async () => {
    high.mockResolvedValue(601);
    logs.mockImplementation(async (_id, seq = 0, limit = 500) => Array.from({ length: 602 }, (_, i) => i + 1).filter(n => n > seq).slice(0, limit).map(seq => ({ operationId, seq, stream: 'system', content: 'x', ts: now })));
    const response = new Response(); await app.get(DomainStreamsService).open(identity(), 0, response.node);
    expect(response.frames.filter(f => f.startsWith('event: log'))).toHaveLength(601);
    expect(response.frames.at(-1)).toContain('"lastSeq":601'); expect(high).toHaveBeenCalledOnce();
    expect(response.listenerCount('close')).toBe(0);
  });
  it('joins persisted replay to live DB writes and finishes after terminal status', async () => {
    vi.useFakeTimers(); get.mockResolvedValue({ ...terminal, status: 'running', finishedAt: null });
    const response = new Response(); const work = app.get(DomainStreamsService).open(identity(), 0, response.node);
    await vi.advanceTimersByTimeAsync(0); expect(response.frames.join('')).toContain('id: 3');
    get.mockResolvedValue(terminal); high.mockResolvedValue(4);
    logs.mockImplementation(async (_id, seq = 0) => seq < 4 ? [{ operationId, seq: 4, stream: 'stderr', content: 'last', ts: now }] : []);
    await vi.advanceTimersByTimeAsync(500); await work;
    expect(response.frames.join('')).toContain('id: 4'); expect(response.frames.at(-1)).toContain('"lastSeq":4');
  });
  it('pauses DB delivery on backpressure and cleans up on disconnect', async () => {
    vi.useFakeTimers(); const response = new Response(); response.block = true;
    const work = app.get(DomainStreamsService).open(identity(), 0, response.node);
    await vi.advanceTimersByTimeAsync(0); expect(logs).not.toHaveBeenCalled(); expect(response.frames).toHaveLength(1);
    response.destroy(); await work;
    expect(response.listenerCount('drain')).toBe(0); expect(vi.getTimerCount()).toBe(0);
  });
  it('destroys readers stalled for five seconds', async () => {
    vi.useFakeTimers(); const response = new Response(); response.block = true;
    const work = app.get(DomainStreamsService).open(identity(), 0, response.node);
    await vi.advanceTimersByTimeAsync(5000); await work;
    expect(response.destroyed).toBe(true); expect(logs).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
  });
  it('resumes delivery after a drain without buffering further frames', async () => {
    vi.useFakeTimers(); const response = new Response(); response.block = true;
    const work = app.get(DomainStreamsService).open(identity(), 0, response.node);
    await vi.advanceTimersByTimeAsync(0); expect(response.frames).toHaveLength(1);
    response.block = false; response.writableNeedDrain = false; response.emit('drain'); await work;
    expect(response.frames.at(-1)).toContain('event: end'); expect(response.listenerCount('drain')).toBe(0);
  });
  it('heartbeats without ids, expires connections and rechecks revoked access', async () => {
    vi.useFakeTimers(); get.mockResolvedValue({ ...terminal, status: 'running', finishedAt: null }); logs.mockResolvedValue([]);
    const response = new Response(); const work = app.get(DomainStreamsService).open({ ...identity(), expires: Date.now() + 16_000 }, 0, response.node);
    await vi.advanceTimersByTimeAsync(16_000); await work;
    expect(response.frames).toContain(': heartbeat\n\n'); expect(response.frames.at(-1)).toContain('ticket_expired');
    const denied = new Response(); const pending = app.get(DomainStreamsService).open(identity(), 0, denied.node);
    await vi.advanceTimersByTimeAsync(0); get.mockRejectedValue(new NotFoundException());
    await vi.advanceTimersByTimeAsync(500); await pending; expect(denied.frames.at(-1)).toContain('access_revoked');
  });
  it('limits identity connections and releases slots after disconnect', async () => {
    vi.useFakeTimers(); get.mockResolvedValue({ ...terminal, status: 'running', finishedAt: null }); logs.mockResolvedValue([]);
    const responses = Array.from({ length: 4 }, () => new Response());
    const service = app.get(DomainStreamsService); const pending = responses.map(r => service.open(identity(), 0, r.node));
    await vi.advanceTimersByTimeAsync(0);
    await expect(service.open(identity(), 0, new Response().node)).rejects.toMatchObject({ status: 429 });
    responses.forEach(r => r.destroy()); await Promise.all(pending);
    get.mockResolvedValue(terminal); high.mockResolvedValue(0); await service.open(identity(), 0, new Response().node);
  });
});
describe('shared single-use ticket adapter', () => {
  it('reports missing Redis as a fixed 503 without exposing a token', async () => {
    vi.stubEnv('REDIS_URL', ''); const service = new DomainStreamTickets();
    try { await expect(service.issue(projectId, operationId, auth)).rejects.toMatchObject({ status: 503 }); }
    finally { service.onModuleDestroy(); vi.stubEnv('REDIS_URL', 'redis://127.0.0.1:6379/15'); }
  });
  it('consumes atomically across service instances, rejects expired and local issuance', async () => {
    vi.useFakeTimers(); const a = new DomainStreamTickets(), b = new DomainStreamTickets();
    const value = await a.issue(projectId, operationId, auth);
    const results = await Promise.allSettled([a.take(value.ticket, projectId, operationId), b.take(value.ticket, projectId, operationId)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const expired = await a.issue(projectId, operationId, auth); await vi.advanceTimersByTimeAsync(60_001);
    await expect(b.take(expired.ticket, projectId, operationId)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(a.issue(projectId, operationId, { mode: 'local' })).rejects.toBeInstanceOf(ForbiddenException);
    a.onModuleDestroy(); b.onModuleDestroy();
  });
});
