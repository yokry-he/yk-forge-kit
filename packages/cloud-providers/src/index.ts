/** Pluggable cloud-provider layer: JD Cloud LAVM signer/adapter plus a metadata-only generic-SSH entry. */
import { CloudProviderRegistry } from './registry.js';
import { JdcloudLavmAdapter, type JdcloudLavmOptions } from './jdcloud-lavm.js';
import { GenericSshProvider } from './generic-ssh.js';

export type { CloudProviderAdapter } from './types.js';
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
export function createDefaultCloudProviderRegistry(options: JdcloudLavmOptions = {}): CloudProviderRegistry {
  const registry = new CloudProviderRegistry();
  registry.register(new JdcloudLavmAdapter(options));
  registry.register(new GenericSshProvider());
  return registry;
}