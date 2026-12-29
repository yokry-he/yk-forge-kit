import { createHash, createHmac } from 'node:crypto';

export const JDCLOUD_ALGORITHM = 'JDCLOUD2-HMAC-SHA256';
export const JDCLOUD_TERMINATOR = 'jdcloud2_request';

export interface JdcloudCredentials {
  accessKeyId: string;
  secretAccessKey: string;
}

export interface JdcloudSignInput {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  /** Already percent-encoded absolute path, e.g. `/v1/regions/cn-north-1/instances`. */
  path: string;
  query?: Record<string, string | undefined>;
  /** Request payload; empty for requests without a body (e.g. GET). */
  body?: string;
  regionId: string;
  serviceName: string;
  host: string;
  date: Date;
  nonce: string;
}

export interface JdcloudSignedRequest {
  /** Headers to attach verbatim (x-jdcloud-date, x-jdcloud-nonce, content-type when present). */
  headers: Record<string, string>;
  authorization: string;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function hmacBuffer(key: string | Buffer, value: string): Buffer {
  return createHmac('sha256', key).update(value, 'utf8').digest();
}

/** `YYYY-MM-DDTHH:mm:ssZ` -> `YYYYMMDDTHHmmssZ` (the x-jdcloud-date format). */
export function formatJdcloudDate(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
}

/** AWS/JDCloud-compatible URI escaping: unreserved `A-Za-z0-9-_.~` stay, everything else is `%XX`. */
export function jdcloudUriEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function buildCanonicalQueryString(query: Record<string, string | undefined>): string {
  const keys = Object.keys(query).filter((key) => query[key] !== undefined).sort();
  return keys.map((key) => `${jdcloudUriEncode(key)}=${jdcloudUriEncode(query[key] ?? '')}`).join('&');
}

export function canonicalHeaderValue(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
}

export function buildSignedHeaders(headers: Record<string, string>): { names: string[]; lines: string } {
  const names = Object.keys(headers).map((name) => name.toLowerCase()).sort();
  const lines = names.map((name) => `${name}:${canonicalHeaderValue(headers[name] ?? '')}`).join('\n');
  return { names, lines };
}

export function buildCanonicalRequest(
  method: string, path: string, query: string, headerLines: string, signedHeaders: string, payloadHash: string,
): string {
  return [method, path, query, headerLines, '', signedHeaders, payloadHash].join('\n');
}

export function buildCredentialScope(date: string, regionId: string, serviceName: string): string {
  return [date.slice(0, 8), regionId, serviceName, JDCLOUD_TERMINATOR].join('/');
}

export function deriveSigningKey(secretAccessKey: string, date: string, regionId: string, serviceName: string): Buffer {
  const kDate = hmacBuffer(`JDCLOUD2${secretAccessKey}`, date.slice(0, 8));
  const kRegion = hmacBuffer(kDate, regionId);
  const kService = hmacBuffer(kRegion, serviceName);
  return hmacBuffer(kService, JDCLOUD_TERMINATOR);
}

export function buildStringToSign(datetime: string, scope: string, canonicalRequest: string): string {
  return [JDCLOUD_ALGORITHM, datetime, scope, sha256Hex(canonicalRequest)].join('\n');
}

export function signJdcloudV2(credentials: JdcloudCredentials, input: JdcloudSignInput): JdcloudSignedRequest {
  const datetime = formatJdcloudDate(input.date);
  const date = datetime.slice(0, 8);
  const body = input.body ?? '';
  const headers: Record<string, string> = {
    host: input.host,
    'x-jdcloud-date': datetime,
    'x-jdcloud-nonce': input.nonce,
    ...(body ? { 'content-type': 'application/json' } : {}),
  };
  const { names: signedHeaders, lines: headerLines } = buildSignedHeaders(headers);
  const query = buildCanonicalQueryString(input.query ?? {});
  const canonicalRequest = buildCanonicalRequest(
    input.method.toUpperCase(), input.path || '/', query, headerLines, signedHeaders.join(';'), sha256Hex(body),
  );
  const scope = buildCredentialScope(date, input.regionId, input.serviceName);
  const stringToSign = buildStringToSign(datetime, scope, canonicalRequest);
  const signingKey = deriveSigningKey(credentials.secretAccessKey, date, input.regionId, input.serviceName);
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');
  const authorization = `${JDCLOUD_ALGORITHM} Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders.join(';')}, Signature=${signature}`;
  const requestHeaders: Record<string, string> = {
    'x-jdcloud-date': datetime,
    'x-jdcloud-nonce': input.nonce,
    ...(body ? { 'content-type': 'application/json' } : {}),
  };
  return { headers: requestHeaders, authorization };
}