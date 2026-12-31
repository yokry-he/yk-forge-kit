import { DeployAnalysisSchema, DeployAnalyzeRequestSchema, DeployApplyRecommendationSchema, HostSetupExecuteRequestSchema,
  HostSetupPlanRequestSchema, HostSetupPlanResponseSchema, HostSetupJobSchema, HostSetupLogEventSchema, type HostSetupMirror,
  DeployTimeoutsSchema, DeployPreflightSchema, DeployTargetSchema, DeploymentSchema, DeployLogEventSchema, BuildStreamTicketSchema,
  DeployTargetCreateSchema, DeployTargetUpdateSchema, type DeployTargetCreate, type DeployTargetUpdate } from '@forgekit/contracts';
import { apiRequest, projectRequest } from './projects';
const path = (projectId: string) => '/' + encodeURIComponent(projectId);
const json = (method: string, input: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
export function getDeployTimeoutDefaults(projectId: string) {
  return projectRequest<unknown>(path(projectId) + '/deploy-timeout-defaults').then(value => DeployTimeoutsSchema.parse(value));
}
export function listDeployTargets(projectId: string) {
  return projectRequest<unknown>(path(projectId) + '/deploy-targets').then(value => DeployTargetSchema.array().parse(value));
}
export function saveDeployTarget(projectId: string, targetId: string | undefined, input: DeployTargetCreate | DeployTargetUpdate) {
  const parsed = (targetId ? DeployTargetUpdateSchema : DeployTargetCreateSchema).parse(input);
  return projectRequest<unknown>(path(projectId) + '/deploy-targets' + (targetId ? '/' + encodeURIComponent(targetId) : ''),
    json(targetId ? 'PATCH' : 'POST', parsed)).then(value => DeployTargetSchema.parse(value));
}
export function removeDeployTarget(projectId: string, targetId: string) {
  return projectRequest<void>(path(projectId) + '/deploy-targets/' + encodeURIComponent(targetId), { method: 'DELETE' });
}
export function preflightDeployTarget(projectId: string, targetId: string) {
  // 队列最长等待 30 秒，另留 Redis 建连和 HTTP 传输时间。
  return apiRequest<unknown>('/projects' + path(projectId) + '/deploy-targets/' + encodeURIComponent(targetId) + '/preflight', json('POST', {}), 40000)
    .then(value => DeployPreflightSchema.parse(value));
}
export function listDeployReleases(projectId: string, targetId: string) {
  return projectRequest<unknown>(path(projectId) + '/deploy-targets/' + encodeURIComponent(targetId) + '/releases')
    .then(value => DeploymentSchema.array().parse(value));
}
export function listDeployments(projectId: string) {
  return projectRequest<unknown>(path(projectId) + '/deployments').then(value => DeploymentSchema.array().parse(value));
}
export function getDeployment(projectId: string, deploymentId: string) {
  return projectRequest<unknown>(path(projectId) + '/deployments/' + encodeURIComponent(deploymentId)).then(value => DeploymentSchema.parse(value));
}
export function triggerDeployment(projectId: string, buildId: string, deployTargetId: string) {
  return projectRequest<unknown>(path(projectId) + '/deployments', json('POST', { buildId, deployTargetId })).then(value => DeploymentSchema.parse(value));
}
export function rollbackDeployment(projectId: string, deploymentId: string) {
  return projectRequest<unknown>(path(projectId) + '/deployments/' + encodeURIComponent(deploymentId) + '/rollback', { method: 'POST' })
    .then(value => DeploymentSchema.parse(value));
}
export function listDeployLogs(projectId: string, deploymentId: string, options: { seq?: number; limit?: number } = {}) {
  const params = new URLSearchParams({ seq: String(options.seq ?? 0), limit: String(options.limit ?? 500) });
  return projectRequest<unknown>(path(projectId) + '/deployments/' + encodeURIComponent(deploymentId) + '/logs?' + params)
    .then(value => DeployLogEventSchema.array().parse(value));
}
export function createDeployStreamTicket(projectId: string, deploymentId: string) {
  return projectRequest<unknown>(path(projectId) + '/deployments/' + encodeURIComponent(deploymentId) + '/log-stream-ticket', { method: 'POST' })
    .then(value => BuildStreamTicketSchema.parse(value));
}
export function deployLogStreamUrl(projectId: string, deploymentId: string, options: { after?: number; ticket?: string } = {}) {
  const params = new URLSearchParams({ after: String(options.after ?? 0), ...(options.ticket ? { ticket: options.ticket } : {}) });
  return '/api/v1/projects' + path(projectId) + '/deployments/' + encodeURIComponent(deploymentId) + '/logs/stream?' + params;
}
export const deployStatusText = { pending: '排队中', running: '部署中', succeeded: '部署成功', failed: '部署失败', canceled: '已取消', rolled_back: '回滚完成' };

export function analyzeDeploySource(projectId: string, buildId: string) {
  return apiRequest<unknown>('/projects' + path(projectId) + '/deployments/analyze',
    json('POST', DeployAnalyzeRequestSchema.parse({ buildId })), 40000).then(value => DeployAnalysisSchema.parse(value));
}

const targetPath = (projectId: string, targetId: string) => path(projectId) + '/deploy-targets/' + encodeURIComponent(targetId);
export function applyDeployRecommendation(projectId: string, targetId: string, buildId: string) {
  return apiRequest<unknown>('/projects' + targetPath(projectId, targetId) + '/apply-recommendation',
    json('POST', DeployApplyRecommendationSchema.parse({ buildId })), 40000).then(value => DeployTargetSchema.parse(value));
}

export function planHostSetup(projectId: string, targetId: string, mirror: HostSetupMirror) {
  return apiRequest<unknown>('/projects' + targetPath(projectId, targetId) + '/setup/plan',
    json('POST', HostSetupPlanRequestSchema.parse({ mirror })), 40000).then(value => HostSetupPlanResponseSchema.parse(value));
}

export function executeHostSetup(projectId: string, targetId: string, mirror: HostSetupMirror, planToken: string) {
  return projectRequest<unknown>(targetPath(projectId, targetId) + '/setup',
    json('POST', HostSetupExecuteRequestSchema.parse({ mirror, planToken, confirmed: true }))).then(value => HostSetupJobSchema.parse(value));
}

const setupJobPath = (projectId: string, jobId: string) => path(projectId) + '/host-setup-jobs/' + encodeURIComponent(jobId);
export function getHostSetupJob(projectId: string, jobId: string) {
  return projectRequest<unknown>(setupJobPath(projectId, jobId)).then(value => HostSetupJobSchema.parse(value));
}
export function listHostSetupLogs(projectId: string, jobId: string, seq: number) {
  return projectRequest<unknown>(setupJobPath(projectId, jobId) + '/logs?' + new URLSearchParams({ seq: String(seq) }))
    .then(value => HostSetupLogEventSchema.array().parse(value));
}
