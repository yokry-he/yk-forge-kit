import { test, expect } from './fixtures';
import { createVueProject, triggerBuild } from './projects';
import type { Page } from '@playwright/test';

let happyProject: Awaited<ReturnType<typeof createVueProject>> | undefined;

test('Flow 1：OIDC → 新手创建 Vue Web → Docker 构建 → 真实预览', async ({ consoleSession }) => {
  const { page, stopTrace } = consoleSession;
  happyProject = await createVueProject(page);
  await triggerBuild(page, happyProject.slug, 'template:vue-web');
  await expect(page.getByTestId('build-status')).toHaveAttribute('data-status', 'succeeded', { timeout: 300_000 });
  await expect(page.getByTestId('build-logs')).toBeVisible();
  await expect(page.getByTestId('build-log-entry').first()).toBeVisible();
  await expect(page.getByTestId('build-log-content')).toContainText(/vite|vue-tsc|pnpm/i);

  // Never record creation responses, bearer hostnames or preview navigation in traces.
  await stopTrace();
  let preview: Page | undefined;
  try {
    await page.getByTestId('create-preview').click();
    await expect(page.getByTestId('preview-url')).toBeVisible();
    const previewUrl = await page.getByTestId('preview-url').inputValue();
    const parsed = new URL(previewUrl);
    if (parsed.protocol !== 'http:' || !parsed.hostname.endsWith('.preview.localhost') || parsed.username || parsed.password) {
      throw new Error('unexpected preview origin');
    }
    preview = await page.context().newPage();
    await preview.goto(previewUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await expect(preview.getByRole('heading', { name: happyProject.name, exact: true })).toBeVisible();
    await expect(preview.getByText('项目创建成功，开始构建你的应用吧。', { exact: true })).toBeVisible();
  } catch {
    // Playwright navigation/assertion errors include the URL and therefore cannot be forwarded.
    throw new Error('Vue Web 真实预览内容验证失败（预览地址已隐藏）；检查预览进程、制品与 Chromium DNS 映射。');
  } finally { await preview?.close(); }
});

test('Flow 2：不支持的来源快速失败 → unknown 诊断 → 完整日志回退', async ({ consoleSession }) => {
  const { page } = consoleSession;
  const { slug } = await createVueProject(page);
  // Existing signed-in API accepts a source reference; the real Docker source adapter
  // rejects it before installing anything. No global runner changes or test catalog.
  await triggerBuild(page, slug, 'e2e:unsupported-source');
  await expect(page.getByTestId('build-status')).toHaveAttribute('data-status', 'failed', { timeout: 60_000 });
  const diagnosis = page.getByTestId('failure-diagnosis');
  await expect(diagnosis).toBeVisible();
  await expect(diagnosis).toHaveAttribute('data-category', 'unknown');
  await expect(diagnosis.getByRole('heading')).toHaveText('失败诊断：暂未识别失败原因');
  await expect(page.getByTestId('diagnosis-log-jump')).toHaveText('查看完整日志');
  await page.getByRole('button', { name: '查看完整日志', exact: true }).click();
  await expect(page.getByTestId('build-log-content')).toBeFocused();
  await expect(page.getByTestId('build-log-content')).toBeInViewport();
});

test('Flow 3：主要控制台页面与项目详情，无应用异常', async ({ consoleSession }) => {
  const { page, appErrors } = consoleSession;
  const pages = [
    ['/auth/login', 'account-page', '用户中心'],
    ['/projects', 'projects-page', '我的项目'],
    ['/projects/new', 'project-create-page', '创建你的下一个项目'],
    ['/projects/new/beginner', 'beginner-page', '新手模式'],
    ['/assets', 'assets-page', '可组合的项目资产'],
  ] as const;
  for (const [path, testId, title] of pages) {
    await page.goto(path);
    await expect(page.getByTestId(testId).getByRole('heading', { level: 1 })).toHaveText(title);
    if (path === '/auth/login') await expect(page.getByTestId('account-verified')).toBeVisible();
    if (path === '/projects') await expect(page.getByText('正在加载项目列表…', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  const { slug, name } = happyProject ?? await createVueProject(page);
  await page.goto(`/projects/${slug}`);
  await expect(page.getByTestId('project-detail').getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '项目功能' })).toBeVisible();
  for (const [nav, landmark] of [['nav-projects', 'projects-page'], ['nav-create', 'project-create-page'],
    ['nav-assets', 'assets-page'], ['nav-account', 'account-page']] as const) {
    await page.getByTestId(nav).click();
    await expect(page.getByTestId(landmark)).toBeVisible();
  }
  await expect(page.getByTestId('account-verified')).toBeVisible();
  expect(appErrors, '主要页面不应产生应用异常或严重 console error').toEqual([]);
});
