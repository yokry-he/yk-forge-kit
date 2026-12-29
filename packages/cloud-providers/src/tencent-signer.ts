import { buildCanonicalRequest, hmacBuffer, sha256Hex } from './signing.js';

const ALGORITHM = 'TC3-HMAC-SHA256';
const CONTENT_TYPE = 'application/json; charset=utf-8';
const SIGNED_HEADERS = 'content-type;host;x-tc-action';

export interface TencentCredentials { secretId: string; secretKey: string }
export interface TencentSignInput {
  service: string;
  host: string;
  action: string;
  version: string;
  region: string;
  timestamp: number;
  payload: string;
}

/** 仅供签名和向量测试使用，派生密钥不得放入返回的请求或日志。 */
export function deriveTencentKeys(secretKey: string, date: string, service: string) {
  const secretDate = hmacBuffer(`TC3${secretKey}`, date);
  const secretService = hmacBuffer(secretDate, service);
  const secretSigning = hmacBuffer(secretService, 'tc3_request');
  return { secretDate, secretService, secretSigning };
}

export function signTencentV3(credentials: TencentCredentials, input: TencentSignInput) {
  const date = new Date(input.timestamp * 1000).toISOString().slice(0, 10);
  const scope = `${date}/${input.service}/tc3_request`;
  const headers = {
    'content-type': CONTENT_TYPE,
    host: input.host.trim(),
    'x-tc-action': input.action.trim(),
    'x-tc-version': input.version,
    'x-tc-timestamp': String(input.timestamp),
    'x-tc-region': input.region,
  };
  // TC3 的规范请求将动作值转为小写，传输时仍保留 API 动作的原始大小写。
  const lines = [`content-type:${CONTENT_TYPE}`, `host:${headers.host}`,
    `x-tc-action:${headers['x-tc-action'].toLowerCase()}`].join('\n');
  const payloadHash = sha256Hex(input.payload);
  const canonicalRequestHash = sha256Hex(buildCanonicalRequest('POST', '/', '', lines, SIGNED_HEADERS, payloadHash));
  const stringToSign = [ALGORITHM, input.timestamp, scope, canonicalRequestHash].join('\n');
  const { secretSigning } = deriveTencentKeys(credentials.secretKey, date, input.service);
  const signature = hmacBuffer(secretSigning, stringToSign).toString('hex');
  const authorization = `${ALGORITHM} Credential=${credentials.secretId}/${scope}, SignedHeaders=${SIGNED_HEADERS}, Signature=${signature}`;
  return { headers, authorization, payloadHash, canonicalRequestHash };
}
