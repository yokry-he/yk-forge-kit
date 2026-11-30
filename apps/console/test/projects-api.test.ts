import { getTemplateVariables, getTemplateConfiguration, updateTemplateConfiguration } from '../src/api/template-variables';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectApiError, listProjects, saveProject } from '../src/api/projects';
import { listProjectAssets, planProjectAsset, upgradeProjectAssetPlan } from '../src/api/project-assets';
import { listProjectMembers, updateProjectMemberRole } from '../src/api/project-members';
import { issueInvitation, listInvitations, redeemInvitation, revokeInvitation } from '../src/api/invitations';
import { getAccessToken } from '../src/auth/session';
import { initializeCurrentAccount, updateCurrentAccountDisplayName, verifyCurrentIdentity } from '../src/api/identity';

vi.mock('../src/auth/session', () => ({ getAccessToken: vi.fn(async () => null) }));

afterEach(() => vi.unstubAllGlobals());

describe('project API client', () => {
  it('lists project records from the backend', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [{ id: 'abc', slug: 'test' }] });
    vi.stubGlobal('fetch', fetch);
    expect(await listProjects()).toHaveLength(1);
    expect(fetch).toHaveBeenCalledWith('/api/v1/projects', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it('sends a JSON project configuration', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ slug: 'demo' }) });
    vi.stubGlobal('fetch', fetch);
    await saveProject({ name: 'demo', template: 'vue-web', features: ['theme'] });
    expect(fetch).toHaveBeenCalledWith('/api/v1/projects', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ name: 'demo', template: 'vue-web', features: ['theme'] }),
    }));
  });

  it('attaches a bearer access token without placing it in the URL or body', async () => {
    vi.mocked(getAccessToken).mockResolvedValueOnce('signed.access.token');
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
    vi.stubGlobal('fetch', fetch);
    await listProjects();
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/projects');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer signed.access.token');
    expect(init.body).toBeUndefined();
  });

  it('uses the backend to verify the current OIDC identity', async () => {
    vi.mocked(getAccessToken).mockResolvedValueOnce('signed.access.token');
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ issuer: 'https://idp.test', subject: 'alice' }) });
    vi.stubGlobal('fetch', fetch);
    expect(await verifyCurrentIdentity()).toEqual({ issuer: 'https://idp.test', subject: 'alice' });
    const [path, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/api/v1/auth/whoami');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer signed.access.token');
  });

  it('rejects an invalid backend identity response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ subject: 'alice' }) }));
    await expect(verifyCurrentIdentity()).rejects.toThrow('无效的身份信息');
  });

  it('initializes a provider-neutral account through an authenticated POST', async () => {
    vi.mocked(getAccessToken).mockResolvedValueOnce('signed.access.token');
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'user-1', displayName: 'YKForgeKit 用户', createdAt: '2026-11-17' }) });
    vi.stubGlobal('fetch', fetch);
    expect((await initializeCurrentAccount()).id).toBe('user-1');
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/account', expect.objectContaining({ method: 'POST' }));
    const [, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer signed.access.token');
  });

  it('updates only the current account display name without a user ID', async () => {
    vi.mocked(getAccessToken).mockResolvedValueOnce('signed.access.token');
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'user-1', displayName: 'Yokry' }) });
    vi.stubGlobal('fetch', fetch);
    expect((await updateCurrentAccountDisplayName('Yokry')).displayName).toBe('Yokry');
    const [path, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/api/v1/auth/account');
    expect(init.method).toBe('PATCH');
    expect(init.body).toBe('{"displayName":"Yokry"}');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer signed.access.token');
  });

  it('reports duplicate project names', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 409, json: async () => ({ message: '项目名称已存在。' }) }));
    await expect(saveProject({ name: 'demo', template: 'vue-web', features: [] }))
      .rejects.toMatchObject({ message: '项目名称已存在。', status: 409 });
  });

  it('distinguishes network failure from HTTP errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(listProjects()).rejects.toBeInstanceOf(ProjectApiError);
    await expect(listProjects()).rejects.toMatchObject({ status: 0 });
  });

  it('loads and plans assets under the selected project', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
    vi.stubGlobal('fetch', fetch);
    await listProjectAssets('my-app');
    await planProjectAsset('my-app', 'official.theme');
    expect(fetch).toHaveBeenNthCalledWith(1, '/api/v1/projects/my-app/assets', expect.any(Object));
    expect(fetch).toHaveBeenNthCalledWith(2, '/api/v1/projects/my-app/assets', expect.objectContaining({ method: 'POST', body: '{"assetId":"official.theme"}' }));
  });

  it('submits only expectedVersion for optimistic upgrade of desired metadata', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: '1.1.0', status: 'planned' }) });
    vi.stubGlobal('fetch', fetch);
    await upgradeProjectAssetPlan('my-app', 'official.theme', '1.0.0');
    const [path, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(path).toBe('/api/v1/projects/my-app/assets/official.theme/plan');
    expect(init.method).toBe('PATCH');
    expect(init.body).toBe('{"expectedVersion":"1.0.0"}');
  });

  it('loads project members and submits scoped role updates', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ members: [], currentRole: null, currentUserId: null }) });
    vi.stubGlobal('fetch', fetch);
    await listProjectMembers('my-app');
    await updateProjectMemberRole('my-app', 'user-id', 'viewer');
    expect(fetch).toHaveBeenNthCalledWith(1, '/api/v1/projects/my-app/members', expect.any(Object));
    expect(fetch).toHaveBeenNthCalledWith(2, '/api/v1/projects/my-app/members/user-id', expect.objectContaining({ method: 'PATCH', body: '{"role":"viewer"}' }));
  });

  it('issues, lists and redeems scoped one-time invitations', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ code: 'a'.repeat(43) }) });
    vi.stubGlobal('fetch', fetch);
    await issueInvitation('my-app', 'editor');
    await listInvitations('my-app');
    await redeemInvitation('a'.repeat(43));
    await revokeInvitation('my-app', 'invitation-id');
    expect(fetch).toHaveBeenNthCalledWith(1, '/api/v1/projects/my-app/invitations', expect.objectContaining({ method: 'POST', body: '{"role":"editor"}' }));
    expect(fetch).toHaveBeenNthCalledWith(2, '/api/v1/projects/my-app/invitations', expect.any(Object));
    expect(fetch).toHaveBeenNthCalledWith(3, '/api/v1/invitations/redeem', expect.objectContaining({ method: 'POST', body: JSON.stringify({ code: 'a'.repeat(43) }) }));
    expect(fetch).toHaveBeenNthCalledWith(4, '/api/v1/projects/my-app/invitations/invitation-id', expect.objectContaining({ method: 'DELETE' }));
  });
});

describe('B29 template variables client', () => {
  it('preserves explicit empty features and version/sample selection in discovery', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ groups: [] }) }); vi.stubGlobal('fetch', fetch);
    await getTemplateVariables('var-fixture', [], 'sample', 'version');
    expect(fetch).toHaveBeenCalledWith('/api/v1/project-templates/var-fixture/variables?features=&sampleId=sample&version=version', expect.anything());
  });
  it('reads empty legacy configuration and sends values with the expected revision', async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: true, text: async () => '' }).mockResolvedValueOnce({ ok: true, json: async () => ({ revision: 2 }) }); vi.stubGlobal('fetch', fetch);
    expect(await getTemplateConfiguration('demo')).toBeNull();
    await updateTemplateConfiguration('demo', 1, { 'app.name': '公开值' });
    expect(fetch).toHaveBeenLastCalledWith('/api/v1/projects/demo/template-configuration', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ revision: 1, templateVariables: { 'app.name': '公开值' } }) }));
  });
});
