import { randomBytes, randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

export interface TestUser { username: string; password: string; dispose(): Promise<void> }

function keycloakBase(): string {
  let url: URL;
  try { url = new URL(process.env.FORGEKIT_KEYCLOAK_URL ?? 'http://127.0.0.1:18080'); }
  catch { throw new Error('FORGEKIT_KEYCLOAK_URL 格式无效。'); }
  if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('FORGEKIT_KEYCLOAK_URL 只允许回环 Keycloak origin。');
  }
  return url.origin;
}

async function adminRequest(url: string, init: RequestInit): Promise<Response> {
  try { return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15_000) }); }
  catch { throw new Error('本机 Keycloak Admin API 不可达。'); }
}

export async function bootstrapUser(): Promise<TestUser> {
  const base = keycloakBase();
  const username = process.env.E2E_USER ?? process.env.DEMO_USER;
  const password = process.env.E2E_PASSWORD ?? process.env.DEMO_PASSWORD;
  if (username || password) {
    if (!username || !password) throw new Error('请同时设置 E2E_USER/E2E_PASSWORD（或 DEMO_USER/DEMO_PASSWORD）。');
    return { username, password, dispose: async () => {} };
  }
  const adminUser = process.env.FORGEKIT_KEYCLOAK_ADMIN_USER;
  const adminPassword = process.env.FORGEKIT_KEYCLOAK_ADMIN_PASSWORD;
  if (!adminUser || !adminPassword) throw new Error('需要测试账号 E2E_USER/E2E_PASSWORD，或 FORGEKIT_KEYCLOAK_ADMIN_USER/FORGEKIT_KEYCLOAK_ADMIN_PASSWORD。');
  const token = async (): Promise<string> => {
    const response = await adminRequest(`${base}/realms/master/protocol/openid-connect/token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli', username: adminUser, password: adminPassword }),
    });
    if (!response.ok) throw new Error(`Keycloak 管理员认证失败（HTTP ${response.status}）。`);
    const data = await response.json() as { access_token?: string };
    if (!data.access_token) throw new Error('Keycloak 未返回管理员令牌。');
    return data.access_token;
  };
  const runUser = `b28-${randomUUID()}`;
  const runPassword = randomBytes(24).toString('base64url');
  const response = await adminRequest(`${base}/admin/realms/forgekit-dev/users`, {
    method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: runUser, email: `${runUser}@example.test`, emailVerified: true,
      firstName: 'E2E', lastName: 'B28', enabled: true, requiredActions: [],
      credentials: [{ type: 'password', value: runPassword, temporary: false }] }),
  });
  if (response.status !== 201) throw new Error(`创建 Keycloak 测试用户失败（HTTP ${response.status}）。`);
  const id = response.headers.get('location')?.split('/').pop();
  if (!id) throw new Error('Keycloak 未返回测试用户 ID。');
  return { username: runUser, password: runPassword, dispose: async () => {
    const deleted = await adminRequest(`${base}/admin/realms/forgekit-dev/users/${encodeURIComponent(id)}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${await token()}` },
    });
    if (![204, 404].includes(deleted.status)) throw new Error(`删除 Keycloak 测试用户失败（HTTP ${deleted.status}）。`);
  } };
}

/** Real product authorization code + PKCE; never use password grant for the SPA. */
export async function login(page: Page, user: TestUser, consoleBase: string): Promise<void> {
  try {
    await page.goto('/auth/login');
    await page.getByRole('button', { name: '前往登录', exact: true }).click();
    await page.waitForURL(url => url.origin === keycloakBase() && url.pathname.startsWith('/realms/forgekit-dev/'));
    await page.locator('#username').fill(user.username);
    await page.locator('#password').fill(user.password);
    await page.locator('#kc-login').click();
    await page.waitForURL(url => url.origin === new URL(consoleBase).origin && !url.pathname.includes('callback'));
    await expect(page.getByTestId('nav-account')).toContainText('已登录');
    await page.goto('/auth/login');
    await expect(page.getByTestId('account-verified')).toBeVisible();
  } catch {
    // Keycloak actions can contain authorization codes; no original errors or password values.
    throw new Error('OIDC 登录或 API 账户同步失败；请检查本机 realm、测试账号与控制台 OIDC 配置。');
  }
}
