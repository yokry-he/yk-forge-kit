import { describe, expect, it } from 'vitest';
import {
  AliyunSwasAdapter, TencentLighthouseAdapter, CloudProviderRegistry, GenericSshProvider, JdcloudLavmAdapter, createDefaultCloudProviderRegistry,
  maskCredentialValue, CloudUnsupportedError,
} from '../src/index';

const lavm = () => new JdcloudLavmAdapter({ fetch: async () => ({ ok: true as const, status: 200, text: async () => '{}' }) });

describe('CloudProviderRegistry', () => {
  it('registers adapters, deduplicates ids, and renders a catalog', () => {
    const registry = new CloudProviderRegistry();
    registry.register(lavm());
    registry.register(new GenericSshProvider());
    expect(() => registry.register(lavm())).toThrow(/cloud_provider_already_registered/);
    const catalog = registry.catalog();
    expect(catalog.providers.map((provider) => provider.id)).toEqual(['jdcloud-lavm', 'generic-ssh']);
    expect(catalog.providers[0]!.supportsInstanceDiscovery).toBe(true);
    expect(catalog.providers[0]!.regions.map((region) => region.id)).toEqual(['cn-north-1', 'cn-east-1', 'cn-east-2', 'cn-south-1', 'cn-hongkong-1']);
  });

  it('resolves known providers and throws a typed unsupported error for unknown ids', () => {
    const registry = createDefaultCloudProviderRegistry();
    const catalog = registry.catalog().providers;
    expect(catalog.map(provider => provider.id)).toEqual(['jdcloud-lavm', 'tencent-lighthouse', 'aliyun-swas', 'generic-ssh']);
    expect(catalog.map(provider => provider.regions.length)).toEqual([5, 16, 14, 0]);
    expect(registry.get('tencent-lighthouse')).toBeInstanceOf(TencentLighthouseAdapter);
    expect(registry.get('aliyun-swas')).toBeInstanceOf(AliyunSwasAdapter);
    expect(registry.get('jdcloud-lavm')).toBeInstanceOf(JdcloudLavmAdapter);
    expect(registry.get('generic-ssh')).toBeInstanceOf(GenericSshProvider);
    expect(() => registry.get('aliyun-sw-as')).toThrow(CloudUnsupportedError);
    expect(registry.has('jdcloud-lavm')).toBe(true);
    expect(registry.has('missing')).toBe(false);
  });

  it('masks secret credential fields fully and access-key fields partially', () => {
    const registry = new CloudProviderRegistry();
    registry.register(lavm());
    const masked = registry.maskCredentials('jdcloud-lavm', { accessKeyId: 'AKID1234567890ABCDEF', secretAccessKey: 'top-secret-value' });
    expect(masked.accessKeyId).toBe('AKID****CDEF');
    // The secret key must never be partially revealed.
    expect(masked.secretAccessKey).toBe('********');
    expect(JSON.stringify(masked)).not.toContain('top-secret-value');
    // Unknown keys are masked as secrets by default (fail-safe).
    expect(registry.maskCredentials('jdcloud-lavm', { accessKeyId: 'AKIDx', secretAccessKey: 's', unknown: 'hush' }).unknown).toBe('********');
  });
});

describe('maskCredentialValue', () => {
  it('fully masks secrets and reveals only bounded prefix/suffix for identifiers', () => {
    expect(maskCredentialValue('anything-at-all', true)).toBe('********');
    expect(maskCredentialValue('short', false)).toBe('s****');
    expect(maskCredentialValue('1234567890AB', false)).toBe('123****0AB');
    expect(maskCredentialValue('1234567890ABCDEF', false)).toBe('1234****CDEF');
  });
});

describe('GenericSshProvider', () => {
  it('advertises metadata only and throws unsupported for every capability method', async () => {
    const provider = new GenericSshProvider();
    expect(provider.metadata.supportsInstanceDiscovery).toBe(false);
    expect(provider.metadata.supportsFirewallManagement).toBe(false);
    expect(provider.metadata.credentialFields).toEqual([]);
    await expect(provider.validateCredentials({})).rejects.toBeInstanceOf(CloudUnsupportedError);
    await expect(provider.listInstances({}, 'x')).rejects.toBeInstanceOf(CloudUnsupportedError);
    await expect(provider.getInstanceDetail({}, 'x', 'i')).rejects.toBeInstanceOf(CloudUnsupportedError);
    await expect(provider.listFirewallRules({}, 'x', 'i')).rejects.toBeInstanceOf(CloudUnsupportedError);
    await expect(provider.ensureFirewallPorts({}, 'x', 'i', [])).rejects.toBeInstanceOf(CloudUnsupportedError);
  });
});