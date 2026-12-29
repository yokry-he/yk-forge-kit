import { z } from 'zod';
import { DeployBasePathSchema, SshHostKeySchema, SshHostSchema, SshPrivateKeySchema, SshUserSchema } from './deploys';

/** One credential field advertised by a provider, e.g. the JD Cloud AccessKey / SecretKey pair. */
export const CloudCredentialFieldSchema = z.strictObject({
  key: z.string().min(1).max(64),
  label: z.string().min(1).max(150),
  secret: z.boolean(),
  required: z.boolean(),
  placeholder: z.string().max(150).optional(),
});
export type CloudCredentialField = z.infer<typeof CloudCredentialFieldSchema>;

export const CloudRegionSchema = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(150),
});
export type CloudRegion = z.infer<typeof CloudRegionSchema>;

/** Wire description of a cloud provider. Discovery/firewall flags drive the console UI affordances. */
export const CloudProviderMetadataSchema = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(150),
  description: z.string().min(1).max(500),
  supportsInstanceDiscovery: z.boolean(),
  supportsFirewallManagement: z.boolean(),
  comingSoon: z.boolean().optional(),
  regions: z.array(CloudRegionSchema),
  credentialFields: z.array(CloudCredentialFieldSchema),
});
export type CloudProviderMetadata = z.infer<typeof CloudProviderMetadataSchema>;

export const CloudProviderCatalogSchema = z.strictObject({
  providers: z.array(CloudProviderMetadataSchema),
});
export type CloudProviderCatalog = z.infer<typeof CloudProviderCatalogSchema>;

/** Credentials are keyed by the provider's credentialField keys; only non-empty strings are accepted. */
export const CloudCredentialValuesSchema = z.record(z.string().min(1), z.string().min(1).max(4096))
  .refine((value) => Object.keys(value).length > 0, '云账号至少需要一个凭据字段。');
export type CloudCredentialValues = z.infer<typeof CloudCredentialValuesSchema>;

export const CloudAccountCreateSchema = z.strictObject({
  provider: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(150),
  defaultRegion: z.string().min(1).max(64),
  credentials: CloudCredentialValuesSchema,
});
export type CloudAccountCreate = z.infer<typeof CloudAccountCreateSchema>;

/** Public representation strictly excludes plaintext credentials; every field is masked. */
export const CloudAccountSchema = z.strictObject({
  id: z.uuid(),
  projectId: z.uuid(),
  provider: z.string().min(1).max(64),
  name: z.string().min(1).max(150),
  defaultRegion: z.string().min(1).max(64),
  maskedCredentials: z.record(z.string(), z.string()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type CloudAccount = z.infer<typeof CloudAccountSchema>;

/** Normalized instance shape returned by any provider adapter. */
export const CloudInstanceSchema = z.strictObject({
  instanceId: z.string().min(1).max(128),
  name: z.string().min(1).max(256),
  region: z.string().min(1).max(64),
  status: z.string().min(1).max(64),
  publicIp: z.string().max(253).nullable().default(null),
  privateIp: z.string().max(253).nullable().default(null),
  osName: z.string().max(256).nullable().default(null),
  cpu: z.number().int().min(0).nullable().default(null),
  memoryGb: z.number().int().min(0).nullable().default(null),
  diskGb: z.number().int().min(0).nullable().default(null),
  createdAt: z.iso.datetime().nullable().default(null),
});
export type CloudInstance = z.infer<typeof CloudInstanceSchema>;

export const CloudInstanceListSchema = z.strictObject({ instances: z.array(CloudInstanceSchema) });
export type CloudInstanceList = z.infer<typeof CloudInstanceListSchema>;

/** One normalized firewall rule. portRange keeps the provider string form, e.g. "80" or "80-90". */
export const CloudFirewallRuleSchema = z.strictObject({
  ruleId: z.string().min(1).max(128),
  protocol: z.enum(['TCP', 'UDP']),
  portRange: z.string().min(1).max(32),
  sourceAddress: z.string().max(64).nullable().default(null),
  remark: z.string().max(255).nullable().default(null),
});
export type CloudFirewallRule = z.infer<typeof CloudFirewallRuleSchema>;

export const CloudFirewallListSchema = z.strictObject({ rules: z.array(CloudFirewallRuleSchema) });
export type CloudFirewallList = z.infer<typeof CloudFirewallListSchema>;

const portString = z.string().regex(/^\d{1,5}$/, '端口必须是 1–65535 的数字。')
  .refine((value) => { const port = Number(value); return port >= 1 && port <= 65535; }, '端口必须是 1–65535 的数字。');
export const EnsureFirewallPortSchema = z.strictObject({
  protocol: z.enum(['TCP', 'UDP']),
  port: portString,
  remark: z.string().max(255).optional(),
  sourceAddress: z.string().max(64).optional(),
});
export type EnsureFirewallPort = z.infer<typeof EnsureFirewallPortSchema>;

export const EnsureFirewallPortsRequestSchema = z.strictObject({
  ports: z.array(EnsureFirewallPortSchema).min(1).max(20),
});
export type EnsureFirewallPortsRequest = z.infer<typeof EnsureFirewallPortsRequestSchema>;

export const EnsureFirewallPortsResponseSchema = z.strictObject({
  created: z.array(CloudFirewallRuleSchema),
  alreadyPresent: z.array(CloudFirewallRuleSchema),
});
export type EnsureFirewallPortsResponse = z.infer<typeof EnsureFirewallPortsResponseSchema>;

/**
 * Import an instance into a deploy target. Reuses the SSH target validations; the host is optional
 * and defaults to the discovered public IP when omitted.
 */
export const CloudImportTargetSchema = z.strictObject({
  name: z.string().trim().min(1).max(150),
  host: SshHostSchema.optional(),
  port: z.number().int().min(1).max(65535).default(22),
  username: z.coerce.string().refine((v) => SshUserSchema.safeParse(v).success, 'SSH 用户必须是专用非 root 账号。'),
  hostKey: SshHostKeySchema,
  basePath: DeployBasePathSchema,
  retention: z.number().int().min(1).max(50).default(5),
  privateKey: SshPrivateKeySchema,
});
export type CloudImportTarget = z.infer<typeof CloudImportTargetSchema>;

/** Inventory query shared by instance listing. */
export const CloudInstancesQuerySchema = z.strictObject({
  region: z.string().min(1).max(64).optional(),
});
export type CloudInstancesQuery = z.infer<typeof CloudInstancesQuerySchema>;

export const CloudFirewallQuerySchema = z.strictObject({
  region: z.string().min(1).max(64).optional(),
});
export type CloudFirewallQuery = z.infer<typeof CloudFirewallQuerySchema>;

export const CloudValidateRequestSchema = z.strictObject({
  region: z.string().min(1).max(64).optional(),
});
export type CloudValidateRequest = z.infer<typeof CloudValidateRequestSchema>;

export const CloudValidateResponseSchema = z.strictObject({
  ok: z.literal(true),
  provider: z.string().min(1).max(64),
  region: z.string().min(1).max(64),
});
export type CloudValidateResponse = z.infer<typeof CloudValidateResponseSchema>;