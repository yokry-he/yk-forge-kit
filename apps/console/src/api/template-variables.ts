import type { TemplateConfiguration, TemplateDescriptor, TemplateValues } from '@forgekit/contracts';
import type { ProjectFeature } from '@forgekit/project-core';
import { apiRequest, projectRequest } from './projects';
export function getTemplateVariables(templateId: string, features: ProjectFeature[], sampleId?: string, version?: string): Promise<TemplateDescriptor> {
  const query = new URLSearchParams({ features: features.join(',') });
  if (sampleId) query.set('sampleId', sampleId);
  if (version) query.set('version', version);
  return apiRequest(`/project-templates/${encodeURIComponent(templateId)}/variables?${query}`);
}
export function getTemplateConfiguration(slug: string): Promise<{ configuration: TemplateConfiguration; descriptor: TemplateDescriptor } | null> {
  return projectRequest(`/${encodeURIComponent(slug)}/template-configuration`, undefined, { emptyAsNull: true });
}
export function updateTemplateConfiguration(slug: string, revision: number, templateVariables: TemplateValues): Promise<TemplateConfiguration> {
  return projectRequest(`/${encodeURIComponent(slug)}/template-configuration`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, templateVariables }) });
}
