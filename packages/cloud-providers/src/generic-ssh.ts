import type {
  CloudCredentialValues, CloudFirewallRule, CloudInstance, CloudProviderMetadata, EnsureFirewallPort,
  EnsureFirewallPortsResponse,
} from '@forgekit/contracts';
import { CloudUnsupportedError } from './errors.js';
import type { CloudProviderAdapter } from './types.js';

/**
 * Metadata-only entry for manually configured SSH hosts. It advertises no discovery or firewall
 * capability; the ordinary SSH deploy-target flow (B12) continues to serve these hosts.
 */
export class GenericSshProvider implements CloudProviderAdapter {
  readonly metadata: CloudProviderMetadata = {
    id: 'generic-ssh',
    name: '通用 SSH 主机',
    description: '通过 SSH 连接任意 Linux 主机，手动填写地址与凭据，不调用任何云厂商 API。',
    supportsInstanceDiscovery: false,
    supportsFirewallManagement: false,
    regions: [],
    credentialFields: [],
  };

  private unsupported(): never { throw new CloudUnsupportedError('通用 SSH 主机不支持云实例发现或防火墙管理。'); }

  async validateCredentials(_credentials: CloudCredentialValues, _region?: string): Promise<void> { this.unsupported(); }
  async listInstances(_credentials: CloudCredentialValues, _region: string): Promise<CloudInstance[]> { this.unsupported(); }
  async getInstanceDetail(_credentials: CloudCredentialValues, _region: string, _instanceId: string): Promise<CloudInstance> { this.unsupported(); }
  async listFirewallRules(_credentials: CloudCredentialValues, _region: string, _instanceId: string): Promise<CloudFirewallRule[]> { this.unsupported(); }
  async ensureFirewallPorts(_credentials: CloudCredentialValues, _region: string, _instanceId: string, _ports: EnsureFirewallPort[]): Promise<EnsureFirewallPortsResponse> { this.unsupported(); }
}