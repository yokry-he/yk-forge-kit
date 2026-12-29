import { createHash, createHmac } from 'node:crypto';

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hmacBuffer(key: string | Buffer, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest();
}

/** 按 RFC 3986 保留非保留字符，空格编码为 %20。 */
export function uriEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function buildCanonicalQueryString(query: Record<string, string | undefined>): string {
  const keys = Object.keys(query).filter((key) => query[key] !== undefined).sort();
  return keys.map((key) => `${uriEncode(key)}=${uriEncode(query[key] ?? '')}`).join('&');
}

export function buildCanonicalRequest(
  method: string, path: string, query: string, headerLines: string, signedHeaders: string, payloadHash: string,
): string {
  return [method, path, query, headerLines, '', signedHeaders, payloadHash].join('\n');
}
