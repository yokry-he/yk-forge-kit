// @vitest-environment jsdom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listProjectSamples } from '@forgekit/project-core';
import { bundledTemplateDescriptors } from '../../../packages/project-core/src/generated-template-descriptors';
import fixtures from '../../../scripts/fixtures/template-samples.json';
import ProjectCreateView from '../src/views/ProjectCreateView.vue';
import BeginnerModeView from '../src/views/BeginnerModeView.vue';
import { getTemplateVariables } from '../src/api/template-variables';
import { saveProject } from '../src/api/projects';
import { classifyNeed, getBeginnerConfig } from '../src/api/beginner';
vi.mock('../src/api/template-variables', () => ({ getTemplateVariables: vi.fn() }));
vi.mock('../src/api/projects', () => ({ saveProject: vi.fn() }));
vi.mock('../src/api/beginner', () => ({ classifyNeed: vi.fn(), getBeginnerConfig: vi.fn(), saveBeginnerConfig: vi.fn(), deleteBeginnerConfig: vi.fn() }));
enableAutoUnmount(afterEach);
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getTemplateVariables).mockImplementation(async (templateId, features, sampleId) => structuredClone(bundledTemplateDescriptors.find(d => d.templateId === templateId && d.sampleId === (sampleId ?? null) && JSON.stringify(d.features) === JSON.stringify(features))!));
  vi.mocked(getBeginnerConfig).mockResolvedValue({ configured: false });
  vi.mocked(saveProject).mockResolvedValue({ slug: 'sample-demo' } as never);
});
async function render(beginner: boolean) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }] });
  await router.push('/projects/new'); await router.isReady();
  const wrapper = mount(beginner ? BeginnerModeView : ProjectCreateView, { global: { plugins: [router] } });
  await flushPromises(); return wrapper;
}
describe.each([false, true])('official sample selection (beginner: %s)', beginner => {
  for (const sample of listProjectSamples()) it(`selects ${sample.id}, displays detected labels and submits the composition`, async () => {
    vi.mocked(classifyNeed).mockResolvedValue({ templateId: sample.templateId, name: 'sample-demo', platforms: sample.templateId === 'tauri-desktop' ? ['tauri-desktop'] : ['web'], source: 'keywords' } as Awaited<ReturnType<typeof classifyNeed>>);
    const wrapper = await render(beginner);
    if (beginner) {
      await wrapper.get('#beginner-need').setValue('创建样板'); await wrapper.get('form').trigger('submit'); await flushPromises();
    } else await wrapper.get(`[data-template="${sample.templateId}"]`).trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-sample=""]').attributes('aria-checked')).toBe('true');
    const picker = wrapper.get(`[data-sample="${sample.id}"]`);
    expect(picker.text()).toContain(sample.name); expect(picker.text()).toContain(sample.description); expect(picker.text()).toContain(sample.icon);
    await picker.trigger('click'); await flushPromises();
    expect(getTemplateVariables).toHaveBeenLastCalledWith(sample.templateId, expect.any(Array), sample.id);
    if (!beginner) { await wrapper.get('[data-testid="project-create-continue"]').trigger('click'); await flushPromises(); }
    const confirm = wrapper.findAll('button').find(b => b.text() === '确认变量字段');
    if (confirm) { await confirm.trigger('click'); await flushPromises(); }
    const descriptor = bundledTemplateDescriptors.find(d => d.sampleId === sample.id)!;
    const fields = descriptor.groups.flatMap(g => g.fields);
    expect(wrapper.findAll('.template-variables .el-form-item')).toHaveLength(fields.length);
    for (const field of fields) expect(wrapper.get(`label[for="template-var-${field.path}"]`).text()).toContain(field.label);
    if (sample.id === 'h5-event') {
      expect(fields).toHaveLength(4);
      for (const field of fields) {
        const input = wrapper.get(`input[id="template-var-${field.path}"]`);
        expect(input.element).toHaveProperty('value', '');
        await input.setValue(fixtures.find(f => f.sampleId === sample.id)!.values[field.path as 'app.name']);
      }
      await flushPromises();
    }
    await wrapper.get(beginner ? '[data-testid="beginner-continue"]' : '[data-testid="project-create-continue"]').trigger('click'); await flushPromises();
    if (!beginner) expect(wrapper.text()).toContain('--sample ' + sample.id);
    await wrapper.get(beginner ? '[data-testid="beginner-create"]' : '[data-testid="project-create-submit"]').trigger('click'); await flushPromises();
    expect(saveProject).toHaveBeenCalledWith(expect.objectContaining({ template: sample.templateId, sampleId: sample.id, templateVariables: expect.objectContaining({ 'app.name': expect.any(String) }) }));
  });
  it('clears a sample when switching bases', async () => {
    vi.mocked(classifyNeed).mockResolvedValue({ templateId: 'vue-web', name: 'sample-demo', platforms: ['web'], source: 'keywords' });
    const wrapper = await render(beginner);
    if (beginner) { await wrapper.get('#beginner-need').setValue('活动'); await wrapper.get('form').trigger('submit'); await flushPromises(); }
    await wrapper.get('[data-sample="h5-event"]').trigger('click'); await flushPromises();
    if (beginner) await wrapper.get('#beginner-template').setValue('nuxt-site');
    else await wrapper.get('[data-template="nuxt-site"]').trigger('click');
    await flushPromises();
    expect(wrapper.get('[data-sample=""]').attributes('aria-checked')).toBe('true');
    expect(getTemplateVariables).toHaveBeenLastCalledWith('nuxt-site', [], undefined);
  });
});
