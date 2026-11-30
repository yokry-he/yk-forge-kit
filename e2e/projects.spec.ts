import { test, expect } from '@playwright/test';
import { createVueProject } from './projects';

// Exercise the real helper in Chromium without OIDC or the application stack.
// An empty section retains its readiness attributes but has zero height.
for (const withDefaults of [false, true]) {
  test(`Vue project helper waits for detection (${withDefaults ? 'visible defaults' : 'hidden zero-field form'})`, async ({ page }) => {
    await page.route('**/projects/new/beginner', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><body>
        <main data-testid="beginner-page">
          <textarea data-testid="beginner-need"></textarea>
          <button>推荐模板</button>
          <h1>确认或调整推荐</h1>
          <select data-testid="beginner-template"><option value="vue-web">Vue Web</option></select>
          <input data-testid="beginner-name">
          <section data-testid="template-variables-form" aria-busy="true" data-ready="false"></section>
          <button data-testid="beginner-continue" disabled>继续</button>
          <button data-testid="beginner-create" hidden>创建项目配置</button>
        </main>
        <script>
          const next = document.querySelector('[data-testid="beginner-continue"]');
          const create = document.querySelector('[data-testid="beginner-create"]');
          next.onclick = () => {
            document.querySelector('h1').textContent = '创建项目';
            next.hidden = true;
            create.hidden = false;
          };
          create.onclick = async () => {
            const name = document.querySelector('[data-testid="beginner-name"]').value;
            const response = await fetch('/api/v1/projects', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
            });
            const project = await response.json();
            history.pushState({}, '', '/projects/' + project.slug);
            document.querySelector('main').dataset.testid = 'project-detail';
            document.querySelector('h1').textContent = project.name;
          };
        </script>
      </body></html>`,
    }));
    const names: string[] = [];
    await page.route('**/api/v1/projects', route => {
      expect(route.request().method()).toBe('POST');
      const { name } = route.request().postDataJSON() as { name: string };
      names.push(name);
      return route.fulfill({ json: { slug: name, name } });
    });

    // Capture helper failures while the test drives asynchronous detection.
    const completed = Promise.allSettled([createVueProject(page)]);
    const variables = page.getByTestId('template-variables-form');
    await expect(page.getByTestId('beginner-name')).toHaveValue(/^b28-/);
    await expect(variables).toHaveAttribute('aria-busy', 'true');
    await expect(variables).toHaveAttribute('data-ready', 'false');
    await expect(page.getByTestId('beginner-continue')).toBeDisabled();
    expect(names).toEqual([]);

    await variables.evaluate((section, defaults) => {
      if (defaults) section.innerHTML = '<label>名称<input required value="默认应用"></label>';
      section.setAttribute('aria-busy', 'false');
    }, withDefaults);
    if (withDefaults) {
      await expect(variables).toBeVisible();
      await expect(variables.getByRole('textbox', { name: '名称' })).toHaveValue('默认应用');
    } else {
      await expect(variables).toBeHidden();
      await expect(variables.locator('input, select, textarea')).toHaveCount(0);
    }
    await variables.evaluate(section => section.setAttribute('data-ready', 'true'));
    await page.getByTestId('beginner-continue').evaluate(button => button.removeAttribute('disabled'));

    const [result] = await completed;
    if (result.status === 'rejected') throw result.reason;
    const project = result.value;
    expect(names).toEqual([project.name]);
    expect(project.slug).toBe(project.name);
  });
}
