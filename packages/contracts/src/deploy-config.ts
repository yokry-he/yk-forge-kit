import { z } from 'zod';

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
