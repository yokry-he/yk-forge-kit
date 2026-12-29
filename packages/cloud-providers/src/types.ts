import type {
  CloudCredentialValues, CloudFirewallRule, CloudInstance, CloudProviderMetadata,
  EnsureFirewallPort, EnsureFirewallPortsResponse,
} from '@forgekit/contracts';

/**
 * Pluggable cloud-provider capability boundary. External services are integrated only through this
 * interface; the REST/DB layers never talk to a vendor API directly.
 */
export interface CloudProviderAdapter {
  readonly metadata: CloudProviderMetadata;
  validateCredentials(credentials: CloudCredentialValues, region?: string): Promise<void>;
  listInstances(credentials: CloudCredentialValues, region: string): Promise<CloudInstance[]>;
  getInstanceDetail(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudInstance>;
  listFirewallRules(credentials: CloudCredentialValues, region: string, instanceId: string): Promise<CloudFirewallRule[]>;
  ensureFirewallPorts(credentials: CloudCredentialValues, region: string, instanceId: string, ports: EnsureFirewallPort[]): Promise<EnsureFirewallPortsResponse>;
}

/**
 * A provider whose credential surface is empty. Implementations advertise `supportsInstanceDiscovery`
 * and `supportsFirewallManagement` as false and throw an unsupported error for discovery/firewall calls.
 */
export const EMPTY_PROVIDER_CREDENTIALS: CloudCredentialValues = {};

export interface FetchResponse { ok: boolean; status: number; text(): Promise<string>; }
export type CloudFetch = (url: string, init: {
  method: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal;
}) => Promise<FetchResponse>;

export interface CloudProviderOptions {
  fetch?: CloudFetch;
  now?: () => Date;
  nonce?: () => string;
  timeoutMs?: number;
}
