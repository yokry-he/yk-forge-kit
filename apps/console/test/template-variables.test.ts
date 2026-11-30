// @vitest-environment jsdom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TemplateDescriptor } from '@forgekit/contracts';
import { createMemoryHistory, createRouter } from 'vue-router';
import TemplateVariablesForm from '../src/components/TemplateVariablesForm.vue';
import ProjectTemplateConfiguration from '../src/components/ProjectTemplateConfiguration.vue';
import ProjectCreateView from '../src/views/ProjectCreateView.vue';
import { getTemplateVariables, getTemplateConfiguration, updateTemplateConfiguration } from '../src/api/template-variables';
import { saveProject } from '../src/api/projects';
vi.mock('../src/api/template-variables', () => ({ getTemplateVariables: vi.fn(), getTemplateConfiguration: vi.fn(), updateTemplateConfiguration: vi.fn() }));
vi.mock('../src/api/projects', () => ({ saveProject: vi.fn() }));
enableAutoUnmount(afterEach);
const descriptor: TemplateDescriptor = { templateId: 'var-fixture', sampleId: null, templateVersion: 'test-version', features: [],
  fileMapDigest: 'a'.repeat(64), schemaDigest: 'b'.repeat(64), scannerVersion: 'b29-json-v1', skippedFiles: 0,
  groups: [{ name: 'app', fields: [
    { path: 'app.message', label: 'app.message', required: true, type: 'string', occurrences: [] },
    { path: 'app.name', label: '应用名称', required: true, type: 'string', default: '默认名称', occurrences: [] },
    { path: 'app.enabled', label: '显示', required: false, type: 'boolean', default: false, occurrences: [] },
    { path: 'app.count', label: '数量', required: false, type: 'number', default: 0, occurrences: [] },
    { path: 'app.theme', label: '配色', required: true, type: 'enum', default: 'light', options: ['light', 'dark'], occurrences: [] },
  ] }] };
const configuration = { sampleId: null, templateVersion: 'test-version', templateDigest: 'a'.repeat(64), schemaDigest: 'b'.repeat(64), revision: 1, templateVariables: { 'app.message': 'original' } };
beforeEach(() => { vi.clearAllMocks(); vi.mocked(getTemplateVariables).mockResolvedValue(descriptor); });
describe('one detected variable form', () => {
  it('has labelled controls, dotted-path fallback, defaults, inline validation and public configuration copy', async () => {
    const wrapper = mount(TemplateVariablesForm, { props: { templateId: 'var-fixture', features: [] } });
    await flushPromises();
    expect(wrapper.findAll('.el-form-item')).toHaveLength(5);
    expect(wrapper.text()).toContain('请勿填写密码');
    expect(wrapper.get('label[for="template-var-app.message"]').text()).toContain('app.message');
    await wrapper.get('input[id="template-var-app.message"]').setValue('  '); await flushPromises();
    await vi.waitFor(() => expect(wrapper.text()).toContain('请填写符合字段规则的值'));
    await wrapper.get('input[id="template-var-app.message"]').setValue('自定义文案'); await flushPromises();
    expect(wrapper.emitted('change')!.at(-1)![0]).toMatchObject({ templateVersion: 'test-version', templateDigest: 'a'.repeat(64), templateVariables: { 'app.message': '自定义文案', 'app.enabled': false, 'app.count': 0 } });
    wrapper.unmount();
  });
  it('discards stale responses and confirms changed field sets', async () => {
    let resolveOld!: (value: TemplateDescriptor) => void;
    vi.mocked(getTemplateVariables).mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    const wrapper = mount(TemplateVariablesForm, { props: { templateId: 'old', features: [] } });
    await wrapper.setProps({ templateId: 'new' }); await flushPromises();
    resolveOld({ ...descriptor, groups: [] }); await flushPromises();
    expect(wrapper.findAll('.el-form-item')).toHaveLength(5);
    vi.mocked(getTemplateVariables).mockResolvedValueOnce({ ...descriptor, groups: [{ name: 'other', fields: [{ path: 'other.name', label: 'other.name', type: 'string', required: true, default: 'value', occurrences: [] }] }] });
    await wrapper.setProps({ features: ['theme'] }); await flushPromises();
    expect(wrapper.text()).toContain('变量字段已变化');
    expect(wrapper.emitted('change')!.at(-1)![0]).toBeUndefined();
    await wrapper.get('button').trigger('click'); await flushPromises();
    expect(wrapper.emitted('change')!.at(-1)![0]).toMatchObject({ templateVariables: { 'other.name': 'value' } });
    wrapper.unmount();
  });
  it('hides extra controls for zero variables and fails closed on authoring errors', async () => {
    vi.mocked(getTemplateVariables).mockResolvedValueOnce({ ...descriptor, groups: [] });
    const wrapper = mount(TemplateVariablesForm, { props: { templateId: 'empty', features: [] } }); await flushPromises();
    expect(wrapper.findAll('.el-form-item')).toHaveLength(0);
    expect(wrapper.emitted('change')!.at(-1)![0]).toMatchObject({ templateVariables: {} });
    vi.mocked(getTemplateVariables).mockRejectedValueOnce(new Error('模板编写错误'));
    await wrapper.setProps({ templateId: 'broken' }); await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain('模板编写错误');
    expect(wrapper.emitted('change')!.at(-1)![0]).toBeUndefined(); wrapper.unmount();
  });
  it('saves a normal Vue project after zero-variable detection without extra fields', async () => {
    vi.mocked(getTemplateVariables).mockImplementation(async (templateId, features) => ({ ...descriptor, templateId, features, groups: [] }));
    vi.mocked(saveProject).mockResolvedValue({ slug: 'my-forge-app' } as never);
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }] });
    await router.push('/projects/new'); await router.isReady();
    const wrapper = mount(ProjectCreateView, { global: { plugins: [router] } }); await flushPromises();
    expect(wrapper.get('[data-testid="project-create-page"]').exists()).toBe(true);
    await wrapper.get('[role="radio"] [data-template="vue-web"]').trigger('click'); await flushPromises();
    await wrapper.get('[data-testid="project-create-continue"]').trigger('click');
    expect(wrapper.get('[data-testid="template-variables-form"]').attributes('data-ready')).toBe('true');
    expect(wrapper.findAll('.template-variables .el-form-item')).toHaveLength(0);
    await wrapper.get('[data-testid="project-create-continue"]').trigger('click');
    const submit = wrapper.get('[data-testid="project-create-submit"]');
    expect(submit.attributes('disabled')).toBeUndefined();
    await submit.trigger('click'); await flushPromises();
    expect(saveProject).toHaveBeenCalledWith(expect.objectContaining({ template: 'vue-web', templateVariables: {}, templateVersion: 'test-version' }));
  });
  it('creates the selectable fixture with detected values and pinned identity', async () => {
    vi.mocked(saveProject).mockResolvedValue({ slug: 'my-forge-app' } as never);
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: ProjectCreateView }] });
    await router.push('/projects/new'); await router.isReady();
    const wrapper = mount(ProjectCreateView, { global: { plugins: [router] } }); await flushPromises();
    await wrapper.get('[role="radio"] [data-template="var-fixture"]').trigger('click'); await flushPromises();
    await wrapper.findAll('button').find(b => b.text() === '继续 →')!.trigger('click');
    await wrapper.get('input[id="template-var-app.message"]').setValue('hello fixture'); await flushPromises();
    await wrapper.findAll('button').find(b => b.text() === '继续 →')!.trigger('click');
    await wrapper.get('.save-button').trigger('click'); await flushPromises();
    expect(saveProject).toHaveBeenCalledWith(expect.objectContaining({ template: 'var-fixture', templateVersion: 'test-version', templateDigest: 'a'.repeat(64), templateVariables: expect.objectContaining({ 'app.message': 'hello fixture' }) }));
    expect(wrapper.text()).toContain('--vars-file template-values.json'); wrapper.unmount();
  });
  it('saves a revision without triggering a rebuild and reports conflicts', async () => {
    vi.mocked(getTemplateConfiguration).mockResolvedValue({ configuration, descriptor });
    vi.mocked(updateTemplateConfiguration).mockResolvedValue({ ...configuration, revision: 2 });
    const wrapper = mount(ProjectTemplateConfiguration, { props: { slug: 'fixture', templateId: 'var-fixture', features: [], canManage: true } }); await flushPromises();
    await wrapper.get('input[id="template-var-app.message"]').setValue('edited'); await flushPromises();
    await wrapper.findAll('button').find(b => b.text() === '保存公开配置')!.trigger('click'); await flushPromises();
    expect(updateTemplateConfiguration).toHaveBeenCalledWith('fixture', 1, expect.objectContaining({ 'app.message': 'edited' }));
    expect(wrapper.text()).toContain('手动发起重新构建');
    vi.mocked(updateTemplateConfiguration).mockRejectedValueOnce(new Error('模板配置已变化，请刷新后重试。'));
    await wrapper.findAll('button').find(b => b.text() === '保存公开配置')!.trigger('click'); await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain('已变化'); wrapper.unmount();
  });
});
