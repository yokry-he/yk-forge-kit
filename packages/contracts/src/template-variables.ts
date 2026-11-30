import { z } from 'zod';

export const TemplateScalarSchema = z.union([z.string().max(16384), z.number().finite(), z.boolean()]);
export type TemplateScalar = z.infer<typeof TemplateScalarSchema>;
export const TemplateValuesSchema = z.record(z.string().min(3).max(200), TemplateScalarSchema)
  .refine(value => Object.keys(value).length <= 256, '模板变量不能超过 256 个。');
export type TemplateValues = z.infer<typeof TemplateValuesSchema>;
export const TemplateValidationSchema = z.strictObject({
  minLength: z.number().int().min(0).max(16384).optional(),
  maxLength: z.number().int().min(0).max(16384).optional(),
  min: z.number().finite().optional(), max: z.number().finite().optional(),
  integer: z.boolean().optional(), format: z.enum(['http-url', 'email', 'desktop-identifier', 'weapp-appid']).optional(),
});
export const TemplateEnrichmentSchema = z.strictObject({
  label: z.string().min(1).max(200).optional(), description: z.string().max(1000).optional(),
  type: z.enum(['string', 'number', 'boolean', 'enum']).optional(), required: z.boolean().optional(),
  default: TemplateScalarSchema.optional(), options: z.array(z.string().min(1).max(200)).min(1).max(100).optional(),
  validation: TemplateValidationSchema.optional(),
});
export const TemplateManifestSchema = z.strictObject({ schemaVersion: z.literal(1),
  variables: z.record(z.string().max(200), TemplateEnrichmentSchema) });
export type TemplateEnrichment = z.infer<typeof TemplateEnrichmentSchema>;
export interface TemplateOccurrence { file: string; line: number; column: number }
export interface TemplateField extends TemplateEnrichment {
  path: string; label: string; type: 'string' | 'number' | 'boolean' | 'enum'; required: boolean;
  occurrences: TemplateOccurrence[];
}
export interface TemplateVariableGroup { name: string; fields: TemplateField[] }
export interface TemplateDescriptor {
  templateId: string; sampleId: string | null; templateVersion: string;
  features: Array<'theme' | 'router' | 'pinia'>;
  fileMapDigest: string; schemaDigest: string; scannerVersion: string; groups: TemplateVariableGroup[];
  skippedFiles: number;
}
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const TemplateConfigurationSchema = z.strictObject({
  sampleId: z.string().min(1).max(64).nullable(), templateVersion: z.string().min(1).max(100),
  templateDigest: digest, schemaDigest: digest, templateVariables: TemplateValuesSchema,
  revision: z.number().int().min(1).max(4294967295),
});
export type TemplateConfiguration = z.infer<typeof TemplateConfigurationSchema>;
export const TemplateSourceSnapshotSchema = z.strictObject({
  name: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).max(60),
  template: z.string().min(1).max(32), features: z.array(z.enum(['theme', 'router', 'pinia'])).max(3),
  configuration: TemplateConfigurationSchema.nullable(),
});
export type TemplateSourceSnapshot = z.infer<typeof TemplateSourceSnapshotSchema>;
export const TemplateConfigurationUpdateSchema = z.strictObject({
  revision: z.number().int().min(1).max(4294967295), templateVariables: TemplateValuesSchema,
});

/** Public catalog data; sample IDs select composition without adding base template IDs. */
export interface ProjectSampleMetadata {
  id: string; templateId: string; name: string; description: string; icon: string;
}
