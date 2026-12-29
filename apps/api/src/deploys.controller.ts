import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { DeployAnalyzeRequestSchema, DeployApplyRecommendationSchema, HostSetupPlanRequestSchema,
  HostSetupExecuteRequestSchema, HostSetupLogsQuerySchema, BuildIdSchema, BuildLogsQuerySchema, DeployCreateSchema, EmptyDeployRequestSchema, DeployTargetCreateSchema, DeployTargetUpdateSchema } from '@forgekit/contracts';
import { parseBuildInput } from './builds.controller';
import { DeploysService } from './deploys.service';
import { ProjectApiGuard } from './project-api.guard';
import { requireProjectAuth, type ProjectAuthRequest } from './project-auth-context';
const id = (value: string) => parseBuildInput(BuildIdSchema, value);

@Controller('api/v1/projects/:id')
@UseGuards(ProjectApiGuard)
export class DeploysController {
  constructor(@Inject(DeploysService) private readonly deploys: DeploysService) {}
  @Header('Cache-Control', 'no-store')
  @Post('deployments/analyze') @HttpCode(200)
  analyze(@Param('id') pid: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    const { buildId } = parseBuildInput(DeployAnalyzeRequestSchema, body);
    return this.deploys.analyze(id(pid), buildId, requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Post('deploy-targets/:targetId/apply-recommendation') @HttpCode(200)
  apply(@Param('id') pid: string, @Param('targetId') tid: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    const { buildId } = parseBuildInput(DeployApplyRecommendationSchema, body);
    return this.deploys.applyRecommendation(id(pid), id(tid), buildId, requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Post('deploy-targets/:targetId/setup/plan') @HttpCode(200)
  plan(@Param('id') pid: string, @Param('targetId') tid: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    const { mirror } = parseBuildInput(HostSetupPlanRequestSchema, body ?? {});
    return this.deploys.planSetup(id(pid), id(tid), mirror, requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Post('deploy-targets/:targetId/setup') @HttpCode(202)
  setup(@Param('id') pid: string, @Param('targetId') tid: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    return this.deploys.setup(id(pid), id(tid), parseBuildInput(HostSetupExecuteRequestSchema, body), requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Get('host-setup-jobs/:jobId')
  setupStatus(@Param('id') pid: string, @Param('jobId') job: string, @Req() req: ProjectAuthRequest) {
    return this.deploys.setupStatus(id(pid), id(job), requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Get('host-setup-jobs/:jobId/logs')
  setupLogs(@Param('id') pid: string, @Param('jobId') job: string, @Query() query: unknown, @Req() req: ProjectAuthRequest) {
    const { seq, limit } = parseBuildInput(HostSetupLogsQuerySchema, query);
    return this.deploys.setupLogs(id(pid), id(job), seq, limit, requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Get('deploy-targets') listTargets(@Param('id') pid: string, @Req() req: ProjectAuthRequest) {
    return this.deploys.listTargets(id(pid), requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Post('deploy-targets') createTarget(@Param('id') pid: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    return this.deploys.saveTarget(id(pid), undefined, parseBuildInput(DeployTargetCreateSchema, body), requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Patch('deploy-targets/:targetId') updateTarget(@Param('id') pid: string, @Param('targetId') tid: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    return this.deploys.saveTarget(id(pid), id(tid), parseBuildInput(DeployTargetUpdateSchema, body), requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Post('deploy-targets/:targetId/preflight') @HttpCode(200)
  preflight(@Param('id') pid: string, @Param('targetId') tid: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    parseBuildInput(EmptyDeployRequestSchema, body ?? {});
    return this.deploys.preflight(id(pid), id(tid), requireProjectAuth(req));
  }
  @Header('Cache-Control', 'no-store')
  @Get('deploy-targets/:targetId/releases')
  releases(@Param('id') pid: string, @Param('targetId') tid: string, @Req() req: ProjectAuthRequest) {
    return this.deploys.releases(id(pid), id(tid), requireProjectAuth(req));
  }
  @Delete('deploy-targets/:targetId') @HttpCode(204)
  removeTarget(@Param('id') pid: string, @Param('targetId') tid: string, @Req() req: ProjectAuthRequest) {
    return this.deploys.removeTarget(id(pid), id(tid), requireProjectAuth(req));
  }
  @Get('deployments') list(@Param('id') pid: string, @Req() req: ProjectAuthRequest) { return this.deploys.list(id(pid), requireProjectAuth(req)); }
  @Post('deployments') trigger(@Param('id') pid: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    const input = parseBuildInput(DeployCreateSchema, body);
    return this.deploys.trigger(id(pid), input.buildId, input.deployTargetId, requireProjectAuth(req));
  }
  @Get('deployments/:deploymentId') get(@Param('id') pid: string, @Param('deploymentId') did: string, @Req() req: ProjectAuthRequest) {
    return this.deploys.get(id(pid), id(did), requireProjectAuth(req));
  }
  @Post('deployments/:deploymentId/rollback') rollback(@Param('id') pid: string, @Param('deploymentId') did: string, @Body() body: unknown, @Req() req: ProjectAuthRequest) {
    parseBuildInput(EmptyDeployRequestSchema, body ?? {});
    return this.deploys.rollback(id(pid), id(did), requireProjectAuth(req));
  }
  @Get('deployments/:deploymentId/logs') logs(@Param('id') pid: string, @Param('deploymentId') did: string, @Query() query: unknown, @Req() req: ProjectAuthRequest) {
    const input = parseBuildInput(BuildLogsQuerySchema, query);
    return this.deploys.logs(id(pid), id(did), input.seq, input.limit, requireProjectAuth(req));
  }
}
