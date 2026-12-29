import type { CloudCredentialValues, CloudProviderCatalog } from '@forgekit/contracts';
import { CloudUnsupportedError } from './errors.js';
import { maskCredentialValue } from './mask.js';
import type { CloudProviderAdapter } from './types.js';

export class CloudProviderRegistry {
  private readonly providers = new Map<string, CloudProviderAdapter>();

  register(adapter: CloudProviderAdapter): void {
    if (this.providers.has(adapter.metadata.id)) {
      throw new Error(`cloud_provider_already_registered:${adapter.metadata.id}`);
    }
    this.providers.set(adapter.metadata.id, adapter);
  }

  get(id: string): CloudProviderAdapter {
    const adapter = this.providers.get(id);
    if (!adapter) throw new CloudUnsupportedError(`未知的云厂商：${id}。`);
    return adapter;
  }

  has(id: string): boolean {
    return this.providers.has(id);
  }

  catalog(): CloudProviderCatalog {
    return { providers: [...this.providers.values()].map((adapter) => adapter.metadata) };
  }

  /** Mask every stored credential so public responses never contain plaintext AK/SK. */
  maskCredentials(providerId: string, credentials: CloudCredentialValues): Record<string, string> {
    const adapter = this.get(providerId);
    const fields = new Map(adapter.metadata.credentialFields.map((field) => [field.key, field.secret]));
    const masked: Record<string, string> = {};
    for (const [key, value] of Object.entries(credentials)) {
      // Unknown keys are treated as secrets (fail-safe) rather than being partially revealed.
      masked[key] = maskCredentialValue(value, fields.get(key) ?? true);
    }
    return masked;
  }
}

/** Shared singleton for the API process; tests construct their own registry to inject mock fetches. */
export const cloudProviderRegistry = new CloudProviderRegistry();