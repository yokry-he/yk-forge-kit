import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { redact } from './redact';

async function assertNoCreateAlert(page: Page): Promise<void> {
  const alerts = page.getByTestId('beginner-page').getByRole('alert');
  const text = await alerts.allTextContents();
  if (text.length) throw new Error(`新手创建界面错误：${redact(text.join('；'))}`);
}

export async function createVueProject(page: Page): Promise<{ slug: string; name: string }> {
  const name = `b28-${randomUUID().slice(0, 12)}`;
  await page.goto('/projects/new/beginner');
  await page.getByTestId('beginner-need').fill('创建一个 Vue Web 工具应用');
  await page.getByRole('button', { name: '推荐模板', exact: false }).click();
  await expect(page.getByRole('heading', { name: '确认或调整推荐' })).toBeVisible();
  // Confirmation is part of the wizard: explicitly select Vue Web even if a user's
  // existing optional AI configuration recommends another supported template.
  await page.getByTestId('beginner-template').selectOption('vue-web');
  await page.getByTestId('beginner-name').fill(name);
  // Detection is asynchronous. Zero fields and valid defaults both become ready
  // without extra input; an empty section has no height and is not visible.
  // Authoring/validation errors must not be bypassed.
  const variables = page.getByTestId('template-variables-form');
  await expect(variables).toBeAttached();
  await expect(variables).toHaveAttribute('aria-busy', 'false');
  await expect(variables).toHaveAttribute('data-ready', 'true');
  const next = page.getByTestId('beginner-continue');
  await expect(next).toBeEnabled();
  await next.click();
  await expect(page.getByRole('heading', { name: '创建项目', exact: true })).toBeVisible();
  await assertNoCreateAlert(page);
  const isCreate = (request: { method(): string; url(): string }) =>
    request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/projects';
  // Register before clicking. Distinguish a missing request from an in-flight API
  // failure; project creation saves metadata and does not wait for CLI generation.
  const requested = page.waitForRequest(isCreate, { timeout: 10_000 }).catch(() => undefined);
  const responded = page.waitForResponse(response => isCreate(response.request()), { timeout: 20_000 })
    .catch(() => undefined);
  try {
    await page.getByTestId('beginner-create').click();
    const request = await requested;
    if (!request) {
      await assertNoCreateAlert(page);
      throw new Error('点击创建后 10 秒内未发出 POST /api/v1/projects；请检查浏览器异常与登录会话。');
    }
    const response = await responded;
    if (!response) {
      await assertNoCreateAlert(page);
      throw new Error('POST /api/v1/projects 已发出，但 20 秒内未收到响应；请检查 API 或请求中断。');
    }
    const body = await response.text();
    if (!response.ok()) throw new Error(`创建项目 API 失败（HTTP ${response.status()}）：${redact(body).slice(0, 2000)}`);
    let project: unknown;
    try { project = JSON.parse(body); }
    catch { throw new Error(`创建项目 API 返回无效 JSON（HTTP ${response.status()}）。`); }
    if (!project || typeof project !== 'object' || !('slug' in project) || typeof project.slug !== 'string'
      || !/^[a-z][a-z0-9-]{0,59}$/.test(project.slug) || !('name' in project) || typeof project.name !== 'string') {
      throw new Error(`创建项目 API 响应缺少有效 slug/name（HTTP ${response.status()}）。`);
    }
    const { slug, name: projectName } = project;
    await assertNoCreateAlert(page);
    await expect(page).toHaveURL(url => url.pathname === `/projects/${encodeURIComponent(slug)}`);
    await expect(page.getByTestId('project-detail').getByRole('heading', { name: projectName, exact: true })).toBeVisible();
    return { slug, name: projectName };
  } catch (error) {
    // Preserve the API failure status/body even when the UI also shows an alert.
    const alerts = await page.getByTestId('beginner-page').getByRole('alert').allTextContents();
    const message = error instanceof Error ? error.message : '新手创建失败。';
    throw new Error(redact(`${message}${alerts.length ? `\n界面提示：${alerts.join('；')}` : ''}`));
  }
}

export async function triggerBuild(page: Page, slug: string, source: string): Promise<void> {
  await page.goto(`/projects/${slug}/builds`);
  await expect(page.getByTestId('build-trigger-form')).toBeVisible();
  await page.getByTestId('build-source-ref').fill(source);
  await page.getByTestId('trigger-build').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${slug}/builds/[^/]+$`));
}
