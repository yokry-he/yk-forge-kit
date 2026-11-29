import { EMBEDDED_SOURCE_DIGEST } from './generated-source-fingerprint.js';
import { bundledTemplateDescriptors } from './generated-template-descriptors.js';
import type { TemplateConfiguration, TemplateDescriptor } from '@forgekit/contracts';
import { findProjectTemplate } from './registry.js';
import { normalizeProjectOptions } from './options.js';
import type { ProjectOptions } from './types.js';
import { describeTemplateScan, fileMapDigest, SCANNER_VERSION, scanTemplateVariables, sha256,
  substituteTemplateVariables, TemplateVariableError, validateTemplateValues } from './template-variables.js';

/** Versioned embedded artifacts. Retaining an older version requires retaining its renderer too. */
export interface TemplateDescriptorCache {
  get(key: string): Promise<TemplateDescriptor | null>;
  set(key: string, descriptor: TemplateDescriptor): Promise<void>;
}
const pending = new Map<string, Promise<TemplateDescriptor>>();
const authoringFailures = new Map<string, TemplateVariableError>();
export async function resolveTemplateVariables(input: ProjectOptions, cache?: TemplateDescriptorCache, ignoreBundled = false): Promise<TemplateDescriptor> {
  const options = normalizeProjectOptions(input), template = findProjectTemplate(options.template)!;
  if (input.sampleId !== undefined && input.sampleId !== null) throw new TemplateVariableError('unsupported_sample');
  const canonical = template.render({ ...options, name: 'forgekit-template' });
  // Source fingerprint pins implementation; canonical variants also cover composed output and enrichment.
  const variants: string[] = [];
  for (let mask = 0; mask < 2 ** template.features.length; mask++) {
    const features = template.features.filter((_, index) => mask & (1 << index)).map(f => f.id);
    variants.push(await fileMapDigest(template.render({ name: 'forgekit-template', template: template.id, features })));
  }
  const templateVersion = 'b29-' + await sha256(JSON.stringify([SCANNER_VERSION, EMBEDDED_SOURCE_DIGEST, variants]));
  if (input.templateVersion !== undefined && input.templateVersion !== templateVersion) throw new TemplateVariableError('version_conflict');
  const digest = await fileMapDigest(canonical);
  if (input.templateDigest !== undefined && input.templateDigest !== digest) throw new TemplateVariableError('digest_conflict');
  const key = await sha256(JSON.stringify([template.id, null, templateVersion, digest, SCANNER_VERSION]));
  if (cache) {
    const cached = await cache.get(key);
    if (cached && cached.templateId === template.id && cached.sampleId === null && cached.templateVersion === templateVersion &&
      cached.fileMapDigest === digest && cached.scannerVersion === SCANNER_VERSION &&
      JSON.stringify(cached.features) === JSON.stringify(options.features) && cached.schemaDigest === await sha256(JSON.stringify(cached.groups))) return structuredClone(cached);
  }
  const bundled = !ignoreBundled && bundledTemplateDescriptors.find(d => d.templateId === template.id && d.sampleId === null &&
    d.templateVersion === templateVersion && d.fileMapDigest === digest && d.scannerVersion === SCANNER_VERSION && JSON.stringify(d.features) === JSON.stringify(options.features));
  if (bundled) { if (cache) await cache.set(key, bundled); return structuredClone(bundled); }
  const failure = authoringFailures.get(key);
  if (failure) throw failure;
  let task = pending.get(key);
  if (!task) {
    try {
      task = describeTemplateScan(scanTemplateVariables(canonical), { templateId: template.id, sampleId: null,
        features: options.features, templateVersion, fileMapDigest: digest });
    } catch (error) {
      if (error instanceof TemplateVariableError) {
        if (authoringFailures.size >= 128) authoringFailures.delete(authoringFailures.keys().next().value!);
        authoringFailures.set(key, error);
      }
      throw error;
    }
    pending.set(key, task);
  }
  try {
    const descriptor = await task;
    if (cache) await cache.set(key, descriptor);
    return structuredClone(descriptor);
  } finally { pending.delete(key); }
}
export async function resolveTemplateConfiguration(input: ProjectOptions, revision = 1): Promise<TemplateConfiguration> {
  const descriptor = await resolveTemplateVariables(input);
  const templateVariables = validateTemplateValues(descriptor.groups, input.templateVariables ?? {});
  // A dry render also checks the actual slug's emitted schema against the canonical map.
  await renderWithDescriptor({ ...input, templateVersion: descriptor.templateVersion,
    templateDigest: descriptor.fileMapDigest, templateVariables }, descriptor);
  return { sampleId: descriptor.sampleId, templateVersion: descriptor.templateVersion,
    templateDigest: descriptor.fileMapDigest, schemaDigest: descriptor.schemaDigest, templateVariables, revision };
}
export async function renderPinnedProjectFiles(input: ProjectOptions): Promise<Record<string, string>> {
  return renderWithDescriptor(input, await resolveTemplateVariables(input));
}
async function renderWithDescriptor(input: ProjectOptions, descriptor: TemplateDescriptor): Promise<Record<string, string>> {
  const options = normalizeProjectOptions(input);
  const files = findProjectTemplate(options.template)!.render(options);
  const scan = scanTemplateVariables(files);
  if (await sha256(JSON.stringify(scan.groups)) !== descriptor.schemaDigest) throw new TemplateVariableError('schema_conflict');
  return substituteTemplateVariables(files, scan, input.templateVariables ?? {});
}
/** Legacy callers keep their historical template behavior until a configuration has been saved. */
export async function renderTemplateSource(source: { name: string; template: ProjectOptions['template']; features: ProjectOptions['features']; configuration?: TemplateConfiguration | null }): Promise<Record<string, string>> {
  if (!source.configuration) {
    const options = normalizeProjectOptions(source);
    const files = findProjectTemplate(options.template)!.render(options);
    return substituteTemplateVariables(files, scanTemplateVariables(files), {});
  }
  const { configuration } = source;
  const descriptor = await resolveTemplateVariables({ ...source, ...configuration });
  if (descriptor.schemaDigest !== configuration.schemaDigest) throw new TemplateVariableError('schema_conflict');
  return renderWithDescriptor({ ...source, ...configuration }, descriptor);
}
