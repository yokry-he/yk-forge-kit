import { describe, expect, it } from 'vitest';
import { parseProxyListen, ProxyListenFieldSchema, ProxyListenSchema } from '../src/deploy-config';

describe('目标代理监听地址', () => {
  it.each([
    ['127.0.0.1:18090', '127.0.0.1', 18090, '127.0.0.1', false],
    ['0.0.0.0:80', '0.0.0.0', 80, '127.0.0.1', true],
    ['192.0.2.1:1023', '192.0.2.1', 1023, '192.0.2.1', true],
    ['[::1]:1024', '::1', 1024, '::1', false],
    ['[::]:1', '::', 1, '::1', true],
    ['[0:0:0:0:0:0:0:0]:8080', '0:0:0:0:0:0:0:0', 8080, '::1', false],
    ['[2001:db8:123::F]:65535', '2001:db8:123::F', 65535, '2001:db8:123::F', false],
  ] as const)('解析 %s 及其探活地址和权限', (value, host, port, probeHost, privileged) => {
    expect(parseProxyListen(value)).toEqual({ host, port, probeHost, privileged });
    expect(ProxyListenSchema.parse(value)).toBe(value);
    expect(ProxyListenFieldSchema.parse(value)).toBe(value);
  });

  it('字段区分省略与清空，单个监听地址必须非空', () => {
    expect(ProxyListenFieldSchema.parse(undefined)).toBeUndefined();
    for (const value of [null, '', '  ']) {
      expect(ProxyListenFieldSchema.parse(value)).toBeNull();
      expect(ProxyListenSchema.safeParse(value).success).toBe(false);
    }
  });

  it.each([
    'localhost:80', 'example.org:80', '80', ':80', '::1:80', '[::1]80', '[::1]:', '[1:2:3]:80',
    '[:::1]:8080', '[::1::2]:80', '[12345::]:80', '[fe80::1%lo]:80', '[127.0.0.1]:80',
    '127.0.0:80', '127.0.00.1:80', '256.1.1.1:80', '127.0.0.1:0', '127.0.0.1:65536', '127.0.0.1:-1',
    '127.0.0.1:8.5', '127.0.0.1:80;', '127.0.0.1:80{}', '127.0.0.1:80\n', ' 127.0.0.1:80',
    '127.0.0.1: 80', '127.0.0.1:80\0', '127.0.0.1:' + '0'.repeat(64) + '1',
  ])('拒绝非法监听地址 %j', value => {
    expect(() => parseProxyListen(value)).toThrow('invalid_proxy_listen');
    expect(ProxyListenSchema.safeParse(value).success).toBe(false);
    expect(ProxyListenFieldSchema.safeParse(value).success).toBe(false);
  });
});
