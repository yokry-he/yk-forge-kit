import { normalizeProjectOptions } from './options.js';
export { normalizeProjectOptions, ProjectValidationError } from './options.js';
import { sampleProcessingPolicy } from './samples/index.js';
import { findProjectTemplate, renderUnresolvedProjectFiles } from './registry.js';
import { scanTemplateVariables, substituteTemplateVariables, TemplateVariableError } from './template-variables.js';
import type { ProjectOptions } from './types.js';

export type {
  ProjectFeature, ProjectFeatureOption, ProjectKind, ProjectOptions, ProjectTarget, ProjectTemplateId, ProjectTemplateMetadata,
} from './types.js';
export { getProjectTemplate, isProjectTemplateId, listProjectTemplates } from './registry.js';

export interface ProjectPlan {
  options: ProjectOptions;
  files: string[];
  commands: string[];
}

export function createProjectPlan(input: ProjectOptions): ProjectPlan {
  const options = normalizeProjectOptions(input);
  const template = findProjectTemplate(options.template)!;
  return {
    options,
    files: Object.keys(renderUnresolvedProjectFiles(options)).filter(path => path !== 'forgekit.template.json').sort(),
    commands: [`cd ${options.name}`, ...template.commands],
  };
}

/** Synchronous unpinned renderer. Versioned materialization uses renderPinnedProjectFiles. */
export function renderProjectFiles(input: ProjectOptions): Record<string, string> {
  if (input.templateVersion !== undefined || input.templateDigest !== undefined) throw new TemplateVariableError('pinned_renderer_required');
  const options = normalizeProjectOptions(input);
  const files = renderUnresolvedProjectFiles(options);
  return substituteTemplateVariables(files, scanTemplateVariables(files, sampleProcessingPolicy(options.sampleId)), input.templateVariables ?? {});
}

export * from './template-variables.js';
export * from './template-resolution.js';

export { listProjectSamples } from './samples/index.js';
