import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { resolveTemplateConfiguration } from '@forgekit/project-core';
import { TemplateWorkspaceSource } from '../src/workspace-source';
import { buildRecord } from './fixtures';
it('renders the queued snapshot without reading mutable project configuration', async () => {
  const root = await mkdtemp(join(tmpdir(), 'b29-source-'));
  try {
    const input = { name: 'queued-fixture', template: 'var-fixture' as const, features: [], templateVariables: { 'app.message': 'queued text' } };
    const configuration = await resolveTemplateConfiguration(input);
    const load = vi.fn(async () => ({ name: 'later-name', template: 'var-fixture', features: [] }));
    const source = new TemplateWorkspaceSource(load);
    const build = { ...buildRecord('var-fixture'), sourceSnapshot: { name: input.name, template: input.template, features: [], configuration } };
    expect(await source.prepare(build, root, new AbortController().signal)).toEqual({ script: 'build', outputDirectory: 'dist' });
    expect(load).not.toHaveBeenCalled();
    expect(JSON.parse(await readFile(join(root, 'src/template-config.json'), 'utf8')).message).toBe('queued text');
    expect(JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).name).toBe('queued-fixture');
  } finally { await rm(root, { recursive: true, force: true }); }
});
it('fails explicitly if a queued snapshot artifact version is unavailable', async () => {
  const configuration = await resolveTemplateConfiguration({ name: 'queued-fixture', template: 'var-fixture', features: [], templateVariables: { 'app.message': 'text' } });
  const source = new TemplateWorkspaceSource(vi.fn());
  const build = { ...buildRecord('var-fixture'), sourceSnapshot: { name: 'queued-fixture', template: 'var-fixture', features: [], configuration: { ...configuration, templateVersion: 'unavailable' } } };
  await expect(source.prepare(build, '/tmp/unused-b29', new AbortController().signal)).rejects.toMatchObject({ code: 'version_conflict' });
});
