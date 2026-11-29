import { Inject, BadRequestException, Body, Controller, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { isProjectTemplateId, normalizeProjectOptions, ProjectValidationError, type ProjectOptions } from '@forgekit/project-core';
import { BeginnerProjectPlatformsSchema, beginnerPlatforms, TemplateValuesSchema } from '@forgekit/contracts';
import { ProjectsService, type CreateProjectInput } from './projects.service';
import { ProjectApiGuard } from './project-api.guard';
import { requireProjectAuth, type ProjectAuthRequest } from './project-auth-context';

@Controller('api/v1/projects')
@UseGuards(ProjectApiGuard)
export class ProjectsController {
  constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  @Get()
  list(@Req() request: ProjectAuthRequest) {
    return this.projects.list(requireProjectAuth(request));
  }

  @Get(':slug')
  find(@Param('slug') slug: string, @Req() request: ProjectAuthRequest) {
    return this.projects.findBySlug(slug, requireProjectAuth(request));
  }

  @Get(':slug/template-configuration')
  configuration(@Param('slug') slug: string, @Req() request: ProjectAuthRequest) {
    return this.projects.templateConfiguration(slug, requireProjectAuth(request));
  }

  @Put(':slug/template-configuration')
  updateConfiguration(@Param('slug') slug: string, @Body() value: unknown, @Req() request: ProjectAuthRequest) {
    return this.projects.updateTemplateConfiguration(slug, value, requireProjectAuth(request));
  }

  @Post()
  create(@Body() value: unknown, @Req() request: ProjectAuthRequest) {
    return this.projects.create(parseCreateProject(value), requireProjectAuth(request));
  }
}

/** Validate the untrusted HTTP payload before it reaches the persistence layer. */
export function parseCreateProject(value: unknown): CreateProjectInput {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('请求体必须是项目配置对象。');
    const input = value as Record<string, unknown>;
    if (typeof input.name !== 'string' || !isProjectTemplateId(input.template) || !Array.isArray(input.features)) {
      throw new BadRequestException('项目名称、模板或能力配置格式不正确。');
    }
    if (input.features.some((feature) => typeof feature !== 'string')) throw new BadRequestException('项目能力格式不正确。');
    try {
      const options = normalizeProjectOptions(input as unknown as ProjectOptions);
      if (input.sampleId !== undefined) {
        if (input.sampleId !== null && (typeof input.sampleId !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(input.sampleId))) throw new BadRequestException('样板标识格式无效。');
        options.sampleId = input.sampleId;
      }
      if (input.templateVersion !== undefined || input.templateDigest !== undefined || input.templateVariables !== undefined) {
        if (typeof input.templateVersion !== 'string' || input.templateVersion.length > 100 || !input.templateVersion ||
          typeof input.templateDigest !== 'string' || !/^[a-f0-9]{64}$/.test(input.templateDigest)) throw new BadRequestException('模板版本或摘要缺失或格式无效。');
        const values = TemplateValuesSchema.safeParse(input.templateVariables ?? {});
        if (!values.success) throw new BadRequestException('模板变量格式无效，只支持公开的字符串、数字与布尔值。');
        options.templateVersion = input.templateVersion; options.templateDigest = input.templateDigest; options.templateVariables = values.data;
      }
      if (input.platforms === undefined) return options;
      const parsed = BeginnerProjectPlatformsSchema.safeParse(input.platforms);
      if (!parsed.success || parsed.data.some(platform => !(options.template === 'var-fixture' ? ['web'] : beginnerPlatforms[options.template]).includes(platform))) {
        throw new BadRequestException('目标平台与模板不兼容或格式无效。');
      }
      return { ...options, platforms: parsed.data };
    } catch (error) {
      if (error instanceof ProjectValidationError) throw new BadRequestException(error.message);
      throw error;
    }
}
