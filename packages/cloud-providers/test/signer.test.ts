import { describe, expect, it } from 'vitest';
import {
  buildCanonicalQueryString, buildCanonicalRequest, buildSignedHeaders, deriveSigningKey, formatJdcloudDate,
  jdcloudUriEncode, signJdcloudV2,
} from '../src/index';

const credentials = { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secretEXAMPLEkey' };
const date = new Date('2026-01-19T07:03:00.000Z');
const nonce = '4c3806b3-e51b-8bd8-f492-d99f0492da85';

describe('JDCLOUD2-HMAC-SHA256 signer', () => {
  it('formats the x-jdcloud-date and URI-encodes per AWS/JDCloud conventions', () => {
    expect(formatJdcloudDate(date)).toBe('20260119T070300Z');
    expect(jdcloudUriEncode('a b*!\'()')).toBe('a%20b%2A%21%27%28%29');
    expect(jdcloudUriEncode('-_.~ABCabc09')).toBe('-_.~ABCabc09');
  });

  it('sorts and encodes query parameters', () => {
    expect(buildCanonicalQueryString({ pageSize: '100', pageNumber: '1' })).toBe('pageNumber=1&pageSize=100');
    expect(buildCanonicalQueryString({ b: 'x y', a: undefined, c: '星' })).toBe('b=x%20y&c=%E6%98%9F');
  });

  it('sorts the signed header set and canonicalizes values', () => {
    const { names, lines } = buildSignedHeaders({ host: 'lavm.jdcloud-api.com', 'x-jdcloud-nonce': nonce, 'x-jdcloud-date': '20260119T070300Z' });
    expect(names).toEqual(['host', 'x-jdcloud-date', 'x-jdcloud-nonce']);
    expect(lines).toBe(`host:lavm.jdcloud-api.com\nx-jdcloud-date:20260119T070300Z\nx-jdcloud-nonce:${nonce}`);
  });

  it('builds the exact canonical request with a blank line before the signed header list', () => {
    const canonical = buildCanonicalRequest('GET', '/v1/regions/cn-north-1/instances', 'pageNumber=1&pageSize=100',
      'host:lavm.jdcloud-api.com\nx-jdcloud-date:20260119T070300Z\nx-jdcloud-nonce:4c3806b3-e51b-8bd8-f492-d99f0492da85',
      'host;x-jdcloud-date;x-jdcloud-nonce',
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(canonical).toBe('GET\n/v1/regions/cn-north-1/instances\npageNumber=1&pageSize=100\n'
      + 'host:lavm.jdcloud-api.com\nx-jdcloud-date:20260119T070300Z\nx-jdcloud-nonce:4c3806b3-e51b-8bd8-f492-d99f0492da85\n'
      + '\nhost;x-jdcloud-date;x-jdcloud-nonce\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('derives the JDCLOUD2 signing key chain deterministically', () => {
    expect(deriveSigningKey('secretEXAMPLEkey', '20260119', 'cn-north-1', 'lavm').toString('hex'))
      .toBe('7fe151e87715b6528e7ea620211a960972804d1da2bf74a97c751d3c061f9f25');
  });

  it('produces the documented golden Authorization header for a fixed date/nonce', () => {
    const signed = signJdcloudV2(credentials, {
      method: 'GET', path: '/v1/regions/cn-north-1/instances',
      query: { pageNumber: '1', pageSize: '100' }, regionId: 'cn-north-1', serviceName: 'lavm',
      host: 'lavm.jdcloud-api.com', date, nonce,
    });
    expect(signed.headers).toEqual({ 'x-jdcloud-date': '20260119T070300Z', 'x-jdcloud-nonce': nonce });
    expect(signed.authorization).toBe('JDCLOUD2-HMAC-SHA256 Credential=AKIDEXAMPLE/20260119/cn-north-1/lavm/jdcloud2_request, '
      + 'SignedHeaders=host;x-jdcloud-date;x-jdcloud-nonce, Signature=4e7765dbd582c08485da6316caaec8d9e8c3c2869bad94388b6a8d6dfe12637f');
  });

  it('is deterministic and includes content-type first when a body is present', () => {
    const once = signJdcloudV2(credentials, { method: 'POST', path: '/v1/regions/cn-north-1/firewallRule', body: '{}',
      regionId: 'cn-north-1', serviceName: 'lavm', host: 'lavm.jdcloud-api.com', date, nonce });
    const twice = signJdcloudV2(credentials, { method: 'POST', path: '/v1/regions/cn-north-1/firewallRule', body: '{}',
      regionId: 'cn-north-1', serviceName: 'lavm', host: 'lavm.jdcloud-api.com', date, nonce });
    expect(once.authorization).toBe(twice.authorization);
    expect(once.authorization).toContain('SignedHeaders=content-type;host;x-jdcloud-date;x-jdcloud-nonce,');
    expect(once.headers['content-type']).toBe('application/json');
    expect(/Signature=[a-f0-9]{64}$/.test(once.authorization)).toBe(true);
    expect(once.authorization).not.toContain(credentials.secretAccessKey);
  });
});