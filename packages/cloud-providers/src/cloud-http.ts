import type { CloudCredentialValues } from '@forgekit/contracts';
import { CloudNetworkError, CloudProviderError } from './errors.js';
import type { CloudProviderOptions } from './types.js';

export type JsonObject = Record<string, unknown>;

export function object(value: unknown): JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : undefined;
}

export function str(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

export function size(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function timestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString().replace('.000Z', 'Z');
}

export function invalidResponse(): CloudProviderError {
  return new CloudProviderError('provider_error', '云平台返回的数据格式异常，请稍后重试。');
}

/** 仅允许错误码进入用户提示。厂商 Message、原始响应和网络异常可能携带请求内容。 */
export function safeCode(code: unknown, status: number, credentials: CloudCredentialValues): string {
  return typeof code === 'string' && /^[A-Za-z][A-Za-z0-9._-]{0,127}$/.test(code)
    && !Object.values(credentials).some(value => value && code.includes(value)) ? code : `HTTP ${status}`;
}

export async function postJson(options: CloudProviderOptions, url: string, headers: Record<string, string>, body?: string) {
  let response, text;
  try {
    response = await (options.fetch ?? fetch)(url, {
      method: 'POST', headers, body, signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
    text = await response.text();
  } catch {
    throw new CloudNetworkError();
  }
  let json: JsonObject | undefined;
  try { json = object(JSON.parse(text)); }
  catch { /* 非 JSON 的网关错误仍按 HTTP 状态分类。 */ }
  if (response.ok && !json) throw invalidResponse();
  return { ok: response.ok, status: response.status, json };
}

export function rows(data: JsonObject, field: string): JsonObject[] {
  const list = data[field];
  if (!Array.isArray(list)) throw invalidResponse();
  return list.map(item => {
    const row = object(item);
    if (!row) throw invalidResponse();
    return row;
  });
}

export const PAGE_SIZE = 100;

/** 分页依据原始记录数，避免过滤非 TCP/UDP 规则后发生偏移错位。 */
export async function collectPages(field: string, load: (offset: number, page: number) => Promise<JsonObject>) {
  const result: JsonObject[] = [];
  for (let page = 1; ; page++) {
    const data = await load(result.length, page);
    const batch = rows(data, field);
    result.push(...batch);
    const total = size(data.TotalCount);
    if (total === null ? batch.length < PAGE_SIZE : result.length >= total) return result;
    // 提前出现空页意味着清单不完整，不能据此创建防火墙规则。
    if (!batch.length) throw invalidResponse();
  }
}
