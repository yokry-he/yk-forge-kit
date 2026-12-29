import { z } from 'zod';
import { ProxyListenSchema } from './deploy-config';

// 主机一键准备环境：探测发行版、规划幂等的 Docker Engine + Compose 插件 + Nginx 安装命令并执行。
export const HOST_SETUP_PLAN_JOB_NAME = 'host-setup-plan';
export const HOST_SETUP_JOB_NAME = 'host-setup';

export const HostSetupDistroSchema = z.enum(['ubuntu', 'debian', 'centos', 'rocky', 'almalinux', 'opencloudos', 'alinux', 'unknown']);
export type HostSetupDistro = z.infer<typeof HostSetupDistroSchema>;

/** 中国镜像选项；none 使用官方源（apt/dnf/yum 发行版源或 Docker 官方仓库）。 */
export const HostSetupMirrorSchema = z.enum(['none', 'aliyun', 'tencent', 'ustc']);
export type HostSetupMirror = z.infer<typeof HostSetupMirrorSchema>;

/** 单个幂等步骤；command 为完整 POSIX 命令，输入已 shell 转义，不含密钥。 */
export const HostSetupStepSchema = z.strictObject({
  id: z.string().min(1).max(64),
  summary: z.string().max(300),
  command: z.string().max(8192),
});
export type HostSetupStep = z.infer<typeof HostSetupStepSchema>;

/** 与已有 Web 服务（BaoTa、1Panel、OpenResty、系统 Nginx）共存的探测结果。 */
export const HostSetupNginxKindSchema = z.enum(['system', 'baota', '1panel', 'openresty', 'custom', 'none']);
export type HostSetupNginxKind = z.infer<typeof HostSetupNginxKindSchema>;
export const HostSetupCoexistenceSchema = z.strictObject({
  port80InUse: z.boolean(),
  port80Owner: z.string().max(64).nullable().default(null),
  nginxKind: HostSetupNginxKindSchema.default('none'),
  suggestedProxyListen: ProxyListenSchema.nullable().default(null),
  reverseProxySnippet: z.string().max(4096).nullable().default(null),
});
export type HostSetupCoexistence = z.infer<typeof HostSetupCoexistenceSchema>;

export const HostSetupPlanSchema = z.strictObject({
  distro: HostSetupDistroSchema,
  mirror: HostSetupMirrorSchema,
  requiresSudo: z.boolean(),
  steps: z.array(HostSetupStepSchema),
  coexistence: HostSetupCoexistenceSchema.optional(),
});
export type HostSetupPlan = z.infer<typeof HostSetupPlanSchema>;

export const HostSetupPlanRequestSchema = z.strictObject({ mirror: HostSetupMirrorSchema.default('none') });
export type HostSetupPlanRequest = z.infer<typeof HostSetupPlanRequestSchema>;

export const HostSetupStatusSchema = z.enum(['pending', 'running', 'succeeded', 'failed']);
export type HostSetupStatus = z.infer<typeof HostSetupStatusSchema>;

export const HostSetupJobSchema = z.strictObject({
  id: z.uuid(),
  projectId: z.uuid(),
  deployTargetId: z.uuid(),
  status: HostSetupStatusSchema,
  distro: HostSetupDistroSchema.nullable().default(null),
  errorCode: z.string().max(64).nullable().default(null),
  createdAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
});
export type HostSetupJob = z.infer<typeof HostSetupJobSchema>;

export const HostSetupLogEventSchema = z.strictObject({
  jobId: z.uuid(),
  seq: z.number().int().min(1),
  stream: z.enum(['stdout', 'stderr', 'system']),
  content: z.string().min(1).max(16384),
  ts: z.iso.datetime(),
});
export type HostSetupLogEvent = z.infer<typeof HostSetupLogEventSchema>;

export const HostSetupLogsQuerySchema = z.strictObject({
  seq: z.coerce.number().int().min(0).max(4294967295).default(0),
  limit: z.coerce.number().int().min(1).max(1000).default(500),
});

const planToken = z.uuid();
export const HostSetupPlanResponseSchema = HostSetupPlanSchema.extend({ planToken });
export type HostSetupPlanResponse = z.infer<typeof HostSetupPlanResponseSchema>;
export const HostSetupExecuteRequestSchema = HostSetupPlanRequestSchema.extend({ confirmed: z.literal(true), planToken });
export type HostSetupExecuteRequest = z.infer<typeof HostSetupExecuteRequestSchema>;

export const HostSetupPlanJobSchema = HostSetupPlanRequestSchema.extend({
  projectId: z.uuid(), targetId: z.uuid(), targetVersion: z.iso.datetime(),
});
export type HostSetupPlanJob = z.infer<typeof HostSetupPlanJobSchema>;

// 只传任务 ID、镜像选项和已确认计划的摘要。SSH 凭据、主机信息与命令均由 Worker 重新取得。
export const HostSetupJobPayloadSchema = z.strictObject({
  jobId: z.uuid(), mirror: HostSetupMirrorSchema, planHash: z.string().regex(/^[a-f0-9]{64}$/),
});
export type HostSetupJobPayload = z.infer<typeof HostSetupJobPayloadSchema>;
