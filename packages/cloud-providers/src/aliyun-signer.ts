import { buildCanonicalQueryString, buildCanonicalRequest, hmacBuffer, sha256Hex } from './signing.js';

const ALGORITHM = 'ACS3-HMAC-SHA256';

export interface AliyunCredentials { accessKeyId: string; accessKeySecret: string }
export interface AliyunSignInput {
  host: string;
  action: string;
  version: string;
  date: Date;
  nonce: string;
  query: Record<string, string>;
}

/** RPC 参数全部放在 URL 中。空请求体不发送 Content-Type，签名与传输共用同一查询串。 */
export function signAliyunV3(credentials: AliyunCredentials, input: AliyunSignInput) {
  const query = buildCanonicalQueryString(input.query);
  const payloadHash = sha256Hex('');
  const headers: Record<string, string> = {
    host: input.host.trim(),
    'x-acs-action': input.action.trim(),
    'x-acs-content-sha256': payloadHash,
    'x-acs-date': input.date.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    'x-acs-signature-nonce': input.nonce.trim(),
    'x-acs-version': input.version.trim(),
  };
  const names = Object.keys(headers).sort();
  const signedHeaders = names.join(';');
  const lines = names.map(name => `${name}:${headers[name]}`).join('\n');
  const canonicalRequestHash = sha256Hex(buildCanonicalRequest('POST', '/', query, lines, signedHeaders, payloadHash));
  const signature = hmacBuffer(credentials.accessKeySecret, `${ALGORITHM}\n${canonicalRequestHash}`).toString('hex');
  const authorization = `${ALGORITHM} Credential=${credentials.accessKeyId},SignedHeaders=${signedHeaders},Signature=${signature}`;
  return { headers, authorization, query, canonicalRequestHash };
}
