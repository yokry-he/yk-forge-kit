import { CloudProviderRegistry } from './registry.js';
import { JdcloudLavmAdapter } from './jdcloud-lavm.js';
import type { CloudProviderOptions } from './types.js';
import { TencentLighthouseAdapter } from './tencent-lighthouse.js';
import { AliyunSwasAdapter } from './aliyun-swas.js';
import { GenericSshProvider } from './generic-ssh.js';

export { TencentLighthouseAdapter, AliyunSwasAdapter };
export { signTencentV3, type TencentCredentials, type TencentSignInput } from './tencent-signer.js';
export { signAliyunV3, type AliyunCredentials, type AliyunSignInput } from './aliyun-signer.js';
export type { CloudProviderAdapter, CloudProviderOptions } from './types.js';
export { EMPTY_PROVIDER_CREDENTIALS } from './types.js';
export * from './errors.js';
export { maskCredentialValue } from './mask.js';
export { CloudProviderRegistry, cloudProviderRegistry } from './registry.js';
export { JdcloudLavmAdapter, type CloudFetch, type JdcloudLavmOptions } from './jdcloud-lavm.js';
export { GenericSshProvider } from './generic-ssh.js';
export {
  JDCLOUD_ALGORITHM, JDCLOUD_TERMINATOR, signJdcloudV2, formatJdcloudDate, jdcloudUriEncode,
  buildCanonicalQueryString, buildCanonicalRequest, buildSignedHeaders, buildCredentialScope,
  buildStringToSign, deriveSigningKey, type JdcloudCredentials, type JdcloudSignInput, type JdcloudSignedRequest,
} from './jdcloud-signer.js';

/** Assemble the process registry with production adapters; pass a mock fetch to override in tests. */
export function createDefaultCloudProviderRegistry(options: CloudProviderOptions = {}): CloudProviderRegistry {
  const registry = new CloudProviderRegistry();
  registry.register(new JdcloudLavmAdapter(options));
  registry.register(new TencentLighthouseAdapter(options));
  registry.register(new AliyunSwasAdapter(options));
  registry.register(new GenericSshProvider());
  return registry;
}