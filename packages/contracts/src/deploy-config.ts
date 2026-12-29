import { z } from 'zod';

/**
 * 解析 Nginx 代理监听地址（IPv4:port 或 [IPv6]:port）。纯函数，拒绝主机名、空白、
 * 控制字符、分号、花括号及非法端口。probeHost 把通配地址映射为可探活的回环地址。
 */
export interface ProxyListen { host: string; port: number; probeHost: string; privileged: boolean; }

function isValidIpv4(host: string): boolean {
  const octets = host.split('.');
  if (octets.length !== 4) return false;
  return octets.every(part => /^[0-9]{1,3}$/.test(part) && !(part.length > 1 && part[0] === '0') && Number(part) <= 255);
}

function isValidIpv6(host: string): boolean {
  if (!host || host.length > 39 || host.includes('%')) return false;
  if (!/^[0-9A-Fa-f:]+$/.test(host)) return false;
  if (host.split('::').length > 2) return false;
  const group = (part: string) => part.length >= 1 && part.length <= 4;
  if (!host.includes('::')) {
    const parts = host.split(':');
    return parts.length === 8 && parts.every(group);
  }
  const [left, right] = host.split('::');
  const leftGroups = left ? left.split(':') : [];
  const rightGroups = right ? right.split(':') : [];
  if (![...leftGroups, ...rightGroups].every(group)) return false;
  return leftGroups.length + rightGroups.length < 8;
}

export function parseProxyListen(value: string): ProxyListen {
  if (typeof value !== 'string' || !value || value.length > 64) throw new Error('invalid_proxy_listen');
  if (/\s/.test(value) || /[;\u0000-\u001f\u007f{}]/.test(value)) throw new Error('invalid_proxy_listen');
  let host: string;
  let portText: string;
  if (value.startsWith('[')) {
    const close = value.indexOf(']');
    if (close <= 0 || close !== value.lastIndexOf(']') || value[close + 1] !== ':') throw new Error('invalid_proxy_listen');
    host = value.slice(1, close);
    portText = value.slice(close + 2);
    if (!isValidIpv6(host)) throw new Error('invalid_proxy_listen');
  } else {
    const colon = value.indexOf(':');
    if (colon <= 0 || colon !== value.lastIndexOf(':')) throw new Error('invalid_proxy_listen');
    host = value.slice(0, colon);
    portText = value.slice(colon + 1);
    if (!isValidIpv4(host)) throw new Error('invalid_proxy_listen');
  }
  if (!/^[0-9]+$/.test(portText)) throw new Error('invalid_proxy_listen');
  const port = Number(portText);
  if (port < 1 || port > 65535) throw new Error('invalid_proxy_listen');
  const probeHost = host === '0.0.0.0' ? '127.0.0.1' : /^[0:]+$/.test(host) ? '::1' : host;
  return { host, port, probeHost, privileged: port < 1024 };
}

/** 校验单个监听地址；空串经 form 归一化为 null 后再校验。 */
export const ProxyListenSchema = z.string().max(64).refine(value => {
  try { parseProxyListen(value); return true; } catch { return false; }
}, 'invalid proxy listen address');

/** 部署目标的 proxyListen 字段：空串归一化为 null，可选。 */
export const ProxyListenFieldSchema = z.preprocess(
  value => (typeof value === 'string' && value.trim() === '' ? null : value),
  ProxyListenSchema.nullable().optional(),
);

export const DeployModeSchema = z.enum(['static', 'container', 'compose']);
export type DeployMode = z.infer<typeof DeployModeSchema>;
const port = z.number().int().min(1).max(65535);
const relative = z.string().max(240).regex(/^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/);
const service = z.string().max(63).regex(/^[a-zA-Z0-9][\w.-]*$/);
const route = z.string().max(200).regex(/^\/[\w.-]+(?:\/[\w.-]+)*$/)
  .refine(path => !path.split('/').some(part => part === '.' || part === '..'));
// 引用只允许仓库名、标签或摘要。凭证应单独在主机上配置。
const image = z.string().max(255).regex(/^(?:[a-z0-9][a-z0-9.-]*(?::[0-9]{1,5})?\/)?[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9][a-z0-9_.-]*)*(?::[\w][\w.-]{0,127})?(?:@sha256:[a-f0-9]{64})?$/);
export const DeployConfigSchema = z.strictObject({
  containerPort: port.default(3000),
  healthPath: route.or(z.literal('/')).default('/health'),
  healthTimeout: z.number().int().min(1).max(10).default(3),
  healthRetries: z.number().int().min(1).max(20).default(10),
  proxyPrefix: route.default('/api'),
  composeFile: relative.default('compose.yaml'),
  imageRef: image.or(z.literal('')).default(''),
  service: service.default('app'),
  frontendService: service.or(z.literal('')).default(''),
  frontendPort: port.default(80),
  staticDir: relative.or(z.literal('')).default(''),
}).refine(c => !c.frontendService || (!c.staticDir && c.frontendService !== c.service));
export type DeployConfig = z.infer<typeof DeployConfigSchema>;
export const deploySettings = {
  mode: DeployModeSchema.optional(),
  config: DeployConfigSchema.nullable().optional(),
};

export const PreflightErrorSchema = z.enum(['preflight_docker', 'preflight_compose', 'preflight_nginx',
  'preflight_disk', 'preflight_tools', 'preflight_path', 'ssh_auth_failed', 'ssh_host_key_mismatch', 'ssh_command_failed']);
export const DeployPreflightSchema = z.strictObject({ ok: z.boolean(), errors: z.array(PreflightErrorSchema).max(9) })
  .refine(result => result.ok === !result.errors.length);
export type DeployPreflight = z.infer<typeof DeployPreflightSchema>;
