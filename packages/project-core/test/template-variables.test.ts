import { EMBEDDED_SOURCE_DIGEST } from '../src/generated-source-fingerprint';
import { embeddedSourceDigest } from '../../../scripts/template-descriptors.mjs';
import { bundledTemplateDescriptors } from '../src/generated-template-descriptors';
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { fileMapDigest, listProjectSamples, listProjectTemplates, renderPinnedProjectFiles, resolveTemplateVariables, scanTemplateVariables, schemaDigest,
  sha256, substituteTemplateVariables, TemplateVariableError, validateTemplateValues } from '../src/index';
const config = (source = '{"name": $M{app.name}}') => ({ 'src/template-config.json': source });
const scan = (source: string) => scanTemplateVariables(config(source));
function code(run: () => unknown, expected: string) {
  try { run(); throw new Error('expected failure'); } catch (error) { expect(error).toBeInstanceOf(TemplateVariableError); expect((error as TemplateVariableError).code).toBe(expected); }
}
describe('auto-detected public JSON variables', () => {
  it('works without a manifest, dedupes, sorts by code point and retains locations', () => {
    const files = { ...config('{"x":$M{z.name},"y":$M{app.naem},"z":$M{app.name}}'), '.hidden/template-config.json': '{"x":$M{app.name}}' };
    const result = scanTemplateVariables(files);
    expect(result.groups.map(g => g.name)).toEqual(['app', 'z']);
    expect(result.groups[0]!.fields.map(f => f.path)).toEqual(['app.naem', 'app.name']);
    expect(result.groups[0]!.fields[1]).toMatchObject({ label: 'app.name', type: 'string', required: true, occurrences: expect.any(Array) });
    expect(result.groups[0]!.fields[1]!.occurrences).toHaveLength(2);
    expect(scanTemplateVariables(Object.fromEntries(Object.entries(files).reverse())).groups).toEqual(result.groups);
    const output = substituteTemplateVariables(files, result, { 'app.name': '甲"\n乙', 'app.naem': 'typo', 'z.name': '$M{app.name}' });
    expect(JSON.parse(output['src/template-config.json'])).toEqual({ x: '$M{app.name}', y: 'typo', z: '甲"\n乙' });
  });
  it('merges enrichment, validates defaults and accepts false and zero without coercion', () => {
    const files = { ...config('{"a":$M{app.enabled},"b":$M{app.count}}'), 'forgekit.template.json': JSON.stringify({ schemaVersion: 1, variables: {
      'app.enabled': { type: 'boolean', label: '开关', required: false, default: false },
      'app.count': { type: 'number', default: 0, validation: { min: 0, integer: true } },
    } }) };
    const result = scanTemplateVariables(files);
    expect(validateTemplateValues(result.groups, {})).toEqual({ 'app.count': 0, 'app.enabled': false });
    expect(JSON.parse(substituteTemplateVariables(files, result, {})['src/template-config.json'])).toEqual({ a: false, b: 0 });
    code(() => validateTemplateValues(result.groups, { 'app.count': '0' }), 'invalid_value');
  });
  it.each([
    [{ 'app.typo': {} }, 'undetected_enrichment'],
    [{ 'app.name': { required: false } }, 'optional_default_required'],
    [{ 'app.name': { default: '' } }, 'invalid_default'],
    [{ 'app.name': { type: 'secret' } }, 'invalid_enrichment'],
    [{ 'app.name': { secret: true } }, 'invalid_enrichment'],
    [{ 'app.name': { type: 'number', default: '1' } }, 'invalid_default'],
    [{ 'app.name': { type: 'enum' } }, 'invalid_enrichment'],
  ])('rejects bad enrichment %j', (variables, expected) => {
    code(() => scanTemplateVariables({ ...config(), 'forgekit.template.json': JSON.stringify({ schemaVersion: 1, variables }) }), expected);
  });
  it.each(['app', 'App.Name', 'app. name', 'app[name]', 'app.__proto__', 'app.constructor', 'prototype.name', ''])('rejects path %s', path => code(() => scan(`{"x":$M{${path}}}`), 'invalid_path'));
  it('rejects prefixes, malformed tokens and reports source locations', () => {
    code(() => scan('{"x":$M{app.name},"y":$M{app.name.short}}'), 'conflicting_paths');
    code(() => scan('{\n"x":$M{app.name'), 'unclosed_token');
    try { scan('{\n"x":$M{app.name'); } catch (error) { expect((error as TemplateVariableError).location).toEqual({ file: 'src/template-config.json', line: 2, column: 5 }); }
  });
  it.each(['{"x":"$M{app.name}"}', '{"x":"hello $M{app.name}"}'])('rejects string positions %s', source => code(() => scan(source), 'json_value_required'));
  it.each(['{$M{app.name}:1}', '{"x":/* $M{app.name} */1}', '{"x":prefix$M{app.name}}', '{"x":[$M{app.name} text]}'])('rejects invalid JSON contexts %s', source => code(() => scan(source), 'invalid_json_context'));
  it.each(['README.md', 'index.html', 'test.sh', 'test.ts', 'src/App.vue', 'other.json'])('reports unsupported context in %s', file => code(() => scanTemplateVariables({ [file]: '$M{app.name}' }), 'unsupported_context'));
  it('rejects unsafe paths and tokens in filenames', () => {
    code(() => scanTemplateVariables({ '$M{app.name}.json': 'x' }), 'token_in_filename');
    code(() => scanTemplateVariables({ '../template-config.json': 'x' }), 'unsafe_file_path');
  });
  it('escapes literals in a single pass', () => {
    const files = { ...config('{"x":$M{{app.name}},"y":"$M{{app.name}}"}'), 'README.md': '$M{{app.name}}' };
    const result = scanTemplateVariables(files);
    expect(result.groups).toEqual([]);
    const output = substituteTemplateVariables(files, result, {});
    expect(JSON.parse(output['src/template-config.json'])).toEqual({ x: '$M{app.name}', y: '$M{app.name}' });
    expect(output['README.md']).toBe('$M{app.name}');
  });
  it('exclusions win; binary and invalid UTF-8 files remain byte-identical', () => {
    const files = { ...config(), '.env.local': '$M{bad}', '.git/x': '$M{bad}', 'nested/node_modules/x': '$M{bad}',
      'dist/x': '$M{bad}', 'pnpm-lock.yaml': '$M{bad}', 'private.key': '$M{bad}', 'x.png': '$M{bad}',
      'invalid.txt': new Uint8Array([0xc3, 0x28]), 'nul.txt': '\0$M{bad}', 'notes.txt': '$M{bad}' };
    const result = scanTemplateVariables(files, { exclude: ['**/notes.txt'] });
    const output = substituteTemplateVariables(files, result, { 'app.name': 'public' });
    expect(output['invalid.txt']).toBe(files['invalid.txt']);
    expect(output['.env.local']).toBe('$M{bad}');
    expect(result.groups).toHaveLength(1);
    expect(scanTemplateVariables(files, { include: ['nothing'] }).groups).toEqual([]);
  });
  it('rejects missing/unknown keys, required whitespace, objects and nonfinite numbers', () => {
    const result = scan('{"x":$M{app.name}}');
    code(() => validateTemplateValues(result.groups, {}), 'missing_keys');
    code(() => validateTemplateValues(result.groups, { 'app.naem': 'x' }), 'unknown_keys');
    code(() => validateTemplateValues(result.groups, JSON.parse('{"__proto__":"x"}')), 'unknown_keys');
    for (const value of ['', '  ']) code(() => validateTemplateValues(result.groups, { 'app.name': value }), 'invalid_value');
    for (const value of [{}, [], NaN, Infinity]) code(() => validateTemplateValues(result.groups, { 'app.name': value }), 'invalid_values');
  });
  it('hashes length-delimited unresolved bytes deterministically', async () => {
    expect(await sha256('abc')).toBe(createHash('sha256').update('abc').digest('hex'));
    expect(await fileMapDigest({ a: 'bc', d: 'e' })).toBe(await fileMapDigest({ d: 'e', a: 'bc' }));
    expect(await fileMapDigest({ a: 'bc' })).not.toBe(await fileMapDigest({ ab: 'c' }));
    expect(await fileMapDigest(config())).not.toBe(await fileMapDigest({ ...config(), 'forgekit.template.json': '{}' }));
  });
  it('pins versions and feature variants; the fixture renders custom public text', async () => {
    const input = { name: 'fixture-demo', template: 'var-fixture' as const, features: [] };
    const descriptor = await resolveTemplateVariables(input);
    expect(descriptor.groups[0]!.fields.find(f => f.path === 'app.message')).toMatchObject({ label: 'app.message', required: true });
    const output = await renderPinnedProjectFiles({ ...input, templateVersion: descriptor.templateVersion, templateDigest: descriptor.fileMapDigest, templateVariables: { 'app.name': '自定义标题', 'app.message': '可见文本', 'display.count': 0, 'display.enabled': false } });
    expect(JSON.parse(output['src/template-config.json']!)).toMatchObject({ title: '自定义标题', message: '可见文本', count: 0, enabled: false });
    expect(output['src/App.vue']).toContain('{{ config.title }}');
    expect(output['forgekit.template.json']).toBeUndefined();
    await expect(resolveTemplateVariables({ ...input, templateVersion: 'missing' })).rejects.toMatchObject({ code: 'version_conflict' });
    await expect(resolveTemplateVariables({ ...input, templateDigest: '0'.repeat(64) })).rejects.toMatchObject({ code: 'digest_conflict' });
  });

  it('keeps group, field, occurrence and enum option array order in schema digests', async () => {
    const files = { ...config('{"x":$M{app.name},"y":$M{app.name},"z":$M{app.mode},"n":$M{display.count}}'),
      'forgekit.template.json': JSON.stringify({ schemaVersion: 1, variables: { 'app.mode': { type: 'enum', options: ['light', 'dark'] } } }) };
    const groups = scanTemplateVariables(files).groups;
    const digest = await schemaDigest(groups);
    for (const change of [
      (copy: typeof groups) => copy.reverse(),
      (copy: typeof groups) => copy[0]!.fields.reverse(),
      (copy: typeof groups) => copy[0]!.fields.find(field => field.path === 'app.name')!.occurrences.reverse(),
      (copy: typeof groups) => copy[0]!.fields.find(field => field.path === 'app.mode')!.options!.reverse(),
    ]) {
      const copy = structuredClone(groups);
      change(copy);
      expect(await schemaDigest(copy)).not.toBe(digest);
    }
  });

  it('uses matching cache entries, repairs misses and rejects stale identities before cache lookup', async () => {
    const store = new Map<string, Awaited<ReturnType<typeof resolveTemplateVariables>>>();
    let hits = 0, writes = 0;
    const cache = { get: async (key: string) => { const result = store.get(key); if (result) hits++; return result ?? null; }, set: async (key: string, value: Awaited<ReturnType<typeof resolveTemplateVariables>>) => { writes++; store.set(key, value); } };
    const input = { name: 'cache-demo', template: 'vue-web' as const, features: [] };
    const first = await resolveTemplateVariables(input, cache);
    expect(await resolveTemplateVariables(input, cache)).toEqual(first); expect(hits).toBe(1); expect(writes).toBe(1);
    await resolveTemplateVariables({ ...input, features: ['router'] }, cache); expect(store.size).toBe(2);
    const key = [...store.keys()][0]!; store.set(key, { ...first, schemaDigest: '0'.repeat(64) });
    expect(await resolveTemplateVariables(input, cache)).toEqual(first); expect(writes).toBe(3);
    await expect(resolveTemplateVariables({ ...input, templateVersion: 'old' }, cache)).rejects.toMatchObject({ code: 'version_conflict' });
  });
  it('hits populated descriptor caches after JSON storage reorders nested object keys', async () => {
    let stored: Awaited<ReturnType<typeof resolveTemplateVariables>> | null = null;
    const cache = {
      get: async (_key: string) => stored,
      set: vi.fn(async (_key: string, descriptor: Awaited<ReturnType<typeof resolveTemplateVariables>>) => {
        stored = JSON.parse(JSON.stringify(descriptor, (_key, value: unknown) =>
          value !== null && typeof value === 'object' && !Array.isArray(value)
            ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)))
            : value));
      }),
    };
    const input = { name: 'cache-demo', template: 'var-fixture' as const, features: [] };
    const first = await resolveTemplateVariables(input, cache);
    expect(JSON.stringify(stored)).not.toBe(JSON.stringify(first));
    expect(first.groups.flatMap(group => group.fields)).toHaveLength(5);
    expect(await resolveTemplateVariables(input, cache)).toEqual(first);
    expect(cache.set).toHaveBeenCalledTimes(1);
  });
  it('scans every official feature variant and retains descriptors', async () => {
    const descriptors = [];
    for (const template of listProjectTemplates()) {
      for (const sampleId of [null, ...listProjectSamples(template.id).map(s => s.id)]) {
        for (let mask = 0; mask < 2 ** template.features.length; mask++) {
          descriptors.push(await resolveTemplateVariables({ name: 'forgekit-template', template: template.id, sampleId,
            features: template.features.filter((_, index) => mask & (1 << index)).map(f => f.id) }));
        }
      }
    }
    expect(EMBEDDED_SOURCE_DIGEST).toBe(await embeddedSourceDigest());
    expect(descriptors).toHaveLength(26);
    expect(descriptors).toEqual(bundledTemplateDescriptors);
    const recomputed = [];
    for (const descriptor of descriptors) recomputed.push(await resolveTemplateVariables({ name: 'forgekit-template', template: descriptor.templateId as 'vue-web', sampleId: descriptor.sampleId, features: descriptor.features }, undefined, true));
    expect(recomputed).toEqual(bundledTemplateDescriptors);
    expect(new Set(descriptors.filter(d => d.templateId === 'vue-web' && d.sampleId === null).map(d => d.fileMapDigest)).size).toBe(8);
  });
});
