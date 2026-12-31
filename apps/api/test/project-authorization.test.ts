import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { users } from '@forgekit/db';
import { ProjectsService } from '../src/projects.service';
import { authorizeDeployment, LOCAL_ADMIN_ID, requireOidc, resolveProjectPrincipal, resolveStreamIdentity } from '../src/project-authorization';

const local = { mode: 'local' } as const;
const oidc = { mode: 'oidc', issuer: 'https://issuer.example', subject: 'CaseSensitive' } as const;

describe('项目操作身份', () => {
  it('本机首次并发请求只初始化一次，失败可重试，且仅写入 users', async () => {
    const upsert = vi.fn().mockRejectedValueOnce(new Error('db')).mockResolvedValue(undefined);
    const values = vi.fn(() => ({ onDuplicateKeyUpdate: upsert }));
    const insert = vi.fn(() => ({ values }));
    const projects = new ProjectsService({ db: { insert } } as never);
    const actor = () => resolveProjectPrincipal(projects, local, 'deploy:manage');
    expect(insert).not.toHaveBeenCalled();
    await expect(actor()).rejects.toMatchObject({ status: 503 });
    const expected = { id: '00000000-0000-4000-8000-000000000001', issuer: 'local', subject: LOCAL_ADMIN_ID };
    expect(await Promise.all([actor(), actor()])).toEqual([expected, expected]);
    expect(await actor()).toEqual(expected);
    expect(insert).toHaveBeenCalledTimes(2);
    expect(insert).toHaveBeenCalledWith(users);
    expect(values).toHaveBeenCalledWith({ id: LOCAL_ADMIN_ID, displayName: '本地管理员' });
    expect(upsert).toHaveBeenCalledWith({ set: { id: LOCAL_ADMIN_ID } });
  });

  it.each([
    ['deploy:manage', 'cloud-write'], ['deploy:manage', 'deploy-write'], ['deploy:run', 'deploy-write'],
    ['deploy:read', undefined], ['deploy:read', 'runtime-start'], ['deploy:read', 'runtime-poll'],
    ['variable:manage', 'variable-write'], ['variable:read', undefined],
  ] as const)(
    'OIDC 保留 %s 权限、成员身份、限流键 %s 和错误顺序', async (permission, quota) => {
      const findById = vi.fn(), findUserId = vi.fn().mockResolvedValue('actor'), ensureLocalAdmin = vi.fn(), consume = vi.fn();
      const authorize = () => authorizeDeployment({ findById, findUserId, ensureLocalAdmin } as never,
        { consume } as never, 'project', oidc, permission, quota);
      const denied = new ForbiddenException('角色不足');
      findById.mockRejectedValueOnce(denied);
      await expect(authorize()).rejects.toBe(denied);
      expect(findUserId).not.toHaveBeenCalled();
      findUserId.mockResolvedValueOnce(null);
      await expect(authorize()).rejects.toThrow('项目成员身份不存在。');
      expect(consume).not.toHaveBeenCalled();
      expect(await authorize()).toBe('actor');
      expect(findById).toHaveBeenCalledWith('project', oidc, permission);
      expect(findUserId).toHaveBeenCalledWith(oidc);
      if (quota) expect(consume).toHaveBeenCalledWith(quota, oidc.issuer, oidc.subject);
      else expect(consume).not.toHaveBeenCalled();
      expect(ensureLocalAdmin).not.toHaveBeenCalled();
    });

  it('无个人身份时拒绝专属操作，OIDC 连接不能使用本机身份票据', async () => {
    for (const capability of ['memberRole', 'invite', 'listInvitations', 'revokeInvitation', 'redeemInvitation',
      'beginner', 'miniProgramUpload', 'android', 'streamTicket'] as const) {
      expect(() => requireOidc(local, capability)).toThrow(ForbiddenException);
      expect(() => requireOidc(oidc, capability)).not.toThrow();
    }
    const resource = { projectId: 'project', deploymentId: 'deployment' };
    await expect(resolveStreamIdentity('oidc', resource, async () => ({ ...resource, auth: local, expires: Date.now() + 5000 })))
      .rejects.toMatchObject({ status: 401 });
  });
});
