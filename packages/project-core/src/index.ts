import { normalizeProjectOptions } from './options.js';
export { normalizeProjectOptions, ProjectValidationError } from './options.js';
import { findProjectTemplate } from './registry.js';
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
    files: Object.keys(template.render(options)).filter(path => path !== 'forgekit.template.json').sort(),
    commands: [`cd ${options.name}`, ...template.commands],
  };
}

/** Synchronous unpinned renderer. Versioned materialization uses renderPinnedProjectFiles. */
export function renderProjectFiles(input: ProjectOptions): Record<string, string> {
  if (input.templateVersion !== undefined || input.templateDigest !== undefined) throw new TemplateVariableError('pinned_renderer_required');
  if (input.sampleId !== undefined && input.sampleId !== null) throw new TemplateVariableError('unsupported_sample');
  const options = normalizeProjectOptions(input);
  const files = findProjectTemplate(options.template)!.render(options);
  return substituteTemplateVariables(files, scanTemplateVariables(files), input.templateVariables ?? {});
}

export * from './template-variables.js';
export * from './template-resolution.js';
