import { BadRequestException, Controller, Get, Inject, Param, Query, Req, Res, UseGuards } from '@nestjs/common';
import { getProjectTemplate, listProjectTemplates, listProjectSamples, resolveTemplateVariables, type ProjectFeature } from '@forgekit/project-core';
import { TemplateScanRepository } from '@forgekit/db';
import { DatabaseService } from './database.service';
import { ProjectApiGuard } from './project-api.guard';
import { requireProjectAuth, type ProjectAuthRequest } from './project-auth-context';
import { templateVariablesError } from './template-variables-error';

@Controller('api/v1/project-templates')
@UseGuards(ProjectApiGuard)
export class ProjectTemplatesController {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  @Get()
  list(@Req() request: ProjectAuthRequest) { requireProjectAuth(request); return listProjectTemplates(); }
  @Get(':templateId/samples')
  samples(@Param('templateId') templateId: string, @Req() request: ProjectAuthRequest) {
    requireProjectAuth(request);
    if (!getProjectTemplate(templateId)) throw new BadRequestException('不支持的项目模板。');
    return listProjectSamples(templateId);
  }
  @Get(':templateId/variables')
  async variables(@Param('templateId') templateId: string, @Query() query: Record<string, unknown>,
    @Req() request: ProjectAuthRequest & { headers: Record<string, string | string[] | undefined> },
    @Res({ passthrough: true }) response: { setHeader(name: string, value: string): void; status(code: number): void }) {
    requireProjectAuth(request);
    const template = getProjectTemplate(templateId);
    if (!template || Object.keys(query).some(k => !['sampleId', 'version', 'features'].includes(k)) ||
      Object.values(query).some(v => typeof v !== 'string' || v.length > 1000)) throw new BadRequestException('模板选择格式无效。');
    try {
      const descriptor = await resolveTemplateVariables({ name: 'forgekit-template', template: template.id,
        features: query.features === undefined ? template.defaultFeatures : (query.features === '' ? [] : (query.features as string).split(',')) as ProjectFeature[],
        ...(query.sampleId ? { sampleId: query.sampleId as string } : {}),
        ...(query.version ? { templateVersion: query.version as string } : {}),
      }, new TemplateScanRepository(this.database.db));
      const etag = `"${descriptor.templateVersion}-${descriptor.fileMapDigest}-${descriptor.schemaDigest}"`;
      response.setHeader('ETag', etag); response.setHeader('Cache-Control', 'private, no-cache');
      if (request.headers['if-none-match'] === etag) { response.status(304); return; }
      return descriptor;
    } catch (error) { templateVariablesError(error); }
  }
}
