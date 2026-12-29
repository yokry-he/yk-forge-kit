import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import {
  BuildIdSchema, CloudAccountCreateSchema, CloudImportTargetSchema, CloudInstanceSchema, CloudInstancesQuerySchema,
  CloudValidateRequestSchema, EnsureFirewallPortsRequestSchema,
} from '@forgekit/contracts';
import { parseBuildInput } from './builds.controller';
import { CloudService } from './cloud.service';
import { ProjectApiGuard } from './project-api.guard';
import { requireProjectAuth, type ProjectAuthRequest } from './project-auth-context';

const pid = (value: string) => parseBuildInput(BuildIdSchema, value);
const instanceId = (value: string) => parseBuildInput(CloudInstanceSchema.shape.instanceId, value);
const regionOf = (query: unknown) => parseBuildInput(CloudInstancesQuerySchema, query ?? {}).region;

@Controller('api/v1/projects/:id')
@UseGuards(ProjectApiGuard)
export class CloudController {
  constructor(@Inject(CloudService) private readonly cloud: CloudService) {}

  @Get('cloud-providers') @Header('Cache-Control', 'no-store')
  providers(@Param('id') id: string, @Req() req: ProjectAuthRequest) {
    return this.cloud.providers(pid(id), requireProjectAuth(req));
  }

  @Get('cloud-accounts') @Header('Cache-Control', 'no-store')
  listAccounts(@Param('id') id: string, @Req() req: ProjectAuthRequest) {
    return this.cloud.listAccounts(pid(id), requireProjectAuth(req));
  }

  @Post('cloud-accounts') @Header('Cache-Control', 'no-store')
  createAccount(@Param('id') id: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    return this.cloud.createAccount(pid(id), parseBuildInput(CloudAccountCreateSchema, body), requireProjectAuth(req));
  }

  @Delete('cloud-accounts/:accountId') @HttpCode(204) @Header('Cache-Control', 'no-store')
  removeAccount(@Param('id') id: string, @Param('accountId') accountId: string, @Req() req: ProjectAuthRequest) {
    return this.cloud.removeAccount(pid(id), pid(accountId), requireProjectAuth(req));
  }

  @Post('cloud-accounts/:accountId/validate') @Header('Cache-Control', 'no-store')
  validate(@Param('id') id: string, @Param('accountId') accountId: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    return this.cloud.validateAccount(pid(id), pid(accountId),
      parseBuildInput(CloudValidateRequestSchema, body ?? {}).region, requireProjectAuth(req));
  }

  @Get('cloud-accounts/:accountId/instances') @Header('Cache-Control', 'no-store')
  instances(@Param('id') id: string, @Param('accountId') accountId: string, @Query() query: unknown, @Req() req: ProjectAuthRequest) {
    return this.cloud.listInstances(pid(id), pid(accountId), regionOf(query), requireProjectAuth(req));
  }

  @Post('cloud-accounts/:accountId/instances/:instanceId/import-target') @Header('Cache-Control', 'no-store')
  importTarget(@Param('id') id: string, @Param('accountId') accountId: string, @Param('instanceId') value: string,
    @Query() query: unknown, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    return this.cloud.importTarget(pid(id), pid(accountId), instanceId(value), regionOf(query),
      parseBuildInput(CloudImportTargetSchema, body), requireProjectAuth(req));
  }

  @Get('cloud-accounts/:accountId/instances/:instanceId/firewall') @Header('Cache-Control', 'no-store')
  firewall(@Param('id') id: string, @Param('accountId') accountId: string, @Param('instanceId') value: string,
    @Query() query: unknown, @Req() req: ProjectAuthRequest) {
    return this.cloud.listFirewall(pid(id), pid(accountId), instanceId(value), regionOf(query), requireProjectAuth(req));
  }

  @Post('cloud-accounts/:accountId/instances/:instanceId/firewall/ensure') @Header('Cache-Control', 'no-store')
  ensure(@Param('id') id: string, @Param('accountId') accountId: string, @Param('instanceId') value: string,
    @Query() query: unknown, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    const input = parseBuildInput(EnsureFirewallPortsRequestSchema, body);
    return this.cloud.ensureFirewall(pid(id), pid(accountId), instanceId(value), regionOf(query), input.ports, requireProjectAuth(req));
  }
}