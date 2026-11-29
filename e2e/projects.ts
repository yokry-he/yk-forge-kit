import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

export async function createVueProject(page: Page): Promise<string> {
  const name = `b28-${randomUUID().slice(0, 12)}`;
  await page.goto('/projects/new/beginner');
  await page.getByTestId('beginner-need').fill('创建一个 Vue Web 工具应用');
  await page.getByRole('button', { name: '推荐模板', exact: false }).click();
  await expect(page.getByRole('heading', { name: '确认或调整推荐' })).toBeVisible();
  // Confirmation is part of the wizard: explicitly select Vue Web even if a user's
  // existing optional AI configuration recommends another supported template.
  await page.getByTestId('beginner-template').selectOption('vue-web');
  await page.getByTestId('beginner-name').fill(name);
  await page.getByRole('button', { name: '继续', exact: false }).click();
  await page.getByRole('button', { name: '创建项目配置', exact: true }).click();
  await expect(page).toHaveURL(`/projects/${name}`);
  await expect(page.getByTestId('project-detail').getByRole('heading', { name, exact: true })).toBeVisible();
  return name;
}

export async function triggerBuild(page: Page, slug: string, source: string): Promise<void> {
  await page.goto(`/projects/${slug}/builds`);
  await expect(page.getByTestId('build-trigger-form')).toBeVisible();
  await page.getByTestId('build-source-ref').fill(source);
  await page.getByTestId('trigger-build').click();
  await expect(page).toHaveURL(new RegExp(`/projects/${slug}/builds/[^/]+$`));
}
