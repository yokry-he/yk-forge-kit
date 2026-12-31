const reasons = [
  'invalid_credentials', 'signature_mismatch', 'missing_permission', 'clock_skew', 'key_expired_or_disabled',
  'rate_limited', 'region_or_service_not_enabled', 'not_found', 'network_unavailable', 'provider_error',
] as const;
export const accessControls = {
  'jdcloud-lavm': 'IAM',
  'tencent-lighthouse': 'CAM',
  'aliyun-swas': 'RAM',
} as const;

export interface CloudError {
  reason: typeof reasons[number];
  provider: keyof typeof accessControls;
  action: string;
  providerCode?: string;
}

/** 只提取渲染所需的字段，丢弃厂商原始响应、未识别的错误码及其他上下文。 */
export function parseCloudError(value: unknown): CloudError | undefined {
  if (!value || typeof value !== 'object') return;
  const { reason, provider, action, providerCode } = value as Record<string, unknown>;
  if (typeof provider !== 'string' || !Object.hasOwn(accessControls, provider)
    || typeof action !== 'string' || !/^(lavm|lighthouse|swas):[a-z0-9_*]{1,96}$/i.test(action)) return;
  const knownReason = reasons.find(key => key === reason);
  if (!knownReason) return;
  return {
    provider: provider as CloudError['provider'], reason: knownReason, action,
    ...(providerCode === 'FirewallRuleLimitExceed' ? { providerCode } : {}),
  };
}
