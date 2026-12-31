import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ProjectPermission } from '@forgekit/identity-core';
import type { InvitationRateLimiter } from './invitation-rate-limiter';
import type { ProjectsService } from './projects.service';
import type { ProjectAuthContext } from './project-auth-context';

export const LOCAL_ADMIN_ID = '00000000-0000-4000-8000-000000000001';

const oidcOnly = {
  memberRole: '成员角色调整需要已验证的 OIDC 身份。',
  invite: '项目邀请需要 OIDC 登录。',
  listInvitations: '请先使用 OIDC 登录。',
  revokeInvitation: '撤销邀请需要 OIDC 登录。',
  redeemInvitation: '只有已登录用户才能兑换邀请。',
  beginner: '新手模式需要已验证的 OIDC 身份。',
  miniProgramUpload: '小程序上传需要已验证的项目成员身份。',
  android: 'Android 打包需要已验证的项目成员身份。',
  streamTicket: '本机模式不能签发日志票据。',
};

/** 这些操作要求真实个人身份，即使底层也使用 deploy 权限，仍须先检查能力。 */
export function requireOidc(auth: ProjectAuthContext, capability: keyof typeof oidcOnly):
  asserts auth is Extract<ProjectAuthContext, { mode: 'oidc' }> {
  if (auth.mode !== 'oidc') throw new ForbiddenException(oidcOnly[capability]);
}

const localPermissions = [
  'build:run', 'build:cancel', 'preview:manage', 'project:update',
  'variable:read', 'variable:manage', 'deploy:read', 'deploy:manage', 'deploy:run',
] as const satisfies readonly ProjectPermission[];
type ActorPermission = typeof localPermissions[number];

/** 仅解析审计主体和限流键。项目及资源归属仍以原始请求上下文校验，不能把本机用户当成 OIDC 成员。 */
export async function resolveProjectPrincipal(projects: Pick<ProjectsService, 'ensureLocalAdmin' | 'findUserId'>,
  auth: ProjectAuthContext, permission: ActorPermission) {
  if (auth.mode === 'local' && localPermissions.includes(permission)) {
    await projects.ensureLocalAdmin();
    return { id: LOCAL_ADMIN_ID, issuer: 'local', subject: LOCAL_ADMIN_ID };
  }
  if (auth.mode !== 'oidc') throw new ForbiddenException();
  const id = await projects.findUserId(auth);
  if (!id) throw permission === 'preview:manage' ? new ForbiddenException() : new ForbiddenException('项目成员身份不存在。');
  return { id, issuer: auth.issuer, subject: auth.subject };
}

/** 构建和预览有不同的资源检查、限流时序，单独调用上面的主体解析以保留原错误优先级。 */
export async function authorizeDeployment(projects: ProjectsService, limiter: InvitationRateLimiter,
  projectId: string, auth: ProjectAuthContext,
  permission: Extract<ActorPermission, `deploy:${string}` | `variable:${string}`>,
  quota?: 'cloud-write' | 'deploy-write' | 'variable-write' | 'runtime-start' | 'runtime-poll') {
  await projects.findById(projectId, auth, permission);
  const actor = await resolveProjectPrincipal(projects, auth, permission);
  if (quota) await limiter.consume(quota, actor.issuer, actor.subject);
  return actor.id;
}

/** 只允许四类服务端日志使用本机免票连接。mode 来自启动配置，不能从查询参数或票据选择。 */
export async function resolveStreamIdentity<T extends { projectId: string }>(
  mode: ProjectAuthContext['mode'], resource: T, take: () => Promise<T & { auth: ProjectAuthContext; expires: number }>,
) {
  if (mode === 'local') return { ...resource, auth: { mode: 'local' as const }, expires: Date.now() + 60_000 };
  const identity = await take();
  if (identity.auth.mode !== 'oidc') throw new UnauthorizedException('日志凭证无效。');
  return identity;
}
