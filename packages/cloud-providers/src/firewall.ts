import type { CloudFirewallRule, EnsureFirewallPort, EnsureFirewallPortsResponse } from '@forgekit/contracts';
import { CloudProviderError } from './errors.js';

export class DuplicateFirewallRule extends CloudProviderError {
  constructor() { super('provider_error', '防火墙规则已存在。'); }
}

export const DEFAULT_SOURCE = '0.0.0.0/0';

export function protocols(value: unknown): CloudFirewallRule['protocol'][] {
  const name = typeof value === 'string' ? value.toUpperCase() : '';
  if (name === 'TCP+UDP') return ['TCP', 'UDP'];
  return name === 'TCP' || name === 'UDP' ? [name] : [];
}

function covers(range: string, port: string): boolean {
  const match = /^(\d{1,5})(?:[/-](\d{1,5}))?$/.exec(range.trim());
  return !!match && Number(match[1]) <= Number(port) && Number(port) <= Number(match[2] ?? match[1]);
}

/** 只传入允许访问的规则。串行写入，厂商报告的并发重复也记为已存在。 */
export async function ensurePorts(existing: CloudFirewallRule[], ports: EnsureFirewallPort[],
  create: (port: EnsureFirewallPort, source: string) => Promise<CloudFirewallRule>,
): Promise<EnsureFirewallPortsResponse> {
  const created: CloudFirewallRule[] = [], alreadyPresent: CloudFirewallRule[] = [];
  for (const port of ports) {
    const source = port.sourceAddress ?? DEFAULT_SOURCE;
    const match = existing.find(rule => rule.protocol === port.protocol && covers(rule.portRange, port.port)
      && (rule.sourceAddress ?? DEFAULT_SOURCE) === source);
    if (match) {
      alreadyPresent.push(match);
      continue;
    }
    let rule: CloudFirewallRule;
    try {
      rule = await create(port, source);
      created.push(rule);
    } catch (error) {
      if (!(error instanceof DuplicateFirewallRule)) throw error;
      // 重复响应没有规则 ID，下一次查询以云端列表为准。
      rule = {
        ruleId: `existing-${port.protocol}-${port.port}-${source}`, protocol: port.protocol, portRange: port.port,
        sourceAddress: source, remark: null,
      };
      alreadyPresent.push(rule);
    }
    existing.push(rule);
  }
  return { created, alreadyPresent };
}
