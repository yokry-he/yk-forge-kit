import {
  CloudAccountCreateSchema, CloudAccountSchema, CloudFirewallListSchema, CloudImportTargetSchema, CloudInstanceListSchema,
  CloudProviderCatalogSchema, CloudValidateResponseSchema, DeployTargetSchema, EnsureFirewallPortsRequestSchema,
  EnsureFirewallPortsResponseSchema, type CloudAccountCreate, type CloudImportTarget, type EnsureFirewallPort,
} from '@forgekit/contracts';
import { projectRequest } from './projects';

const path = (projectId: string) => '/' + encodeURIComponent(projectId);
const json = (method: string, input: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
const withRegion = (region?: string) => (region ? `?region=${encodeURIComponent(region)}` : '');

export function listCloudProviders(projectId: string) {
  return projectRequest<unknown>(path(projectId) + '/cloud-providers').then((value) => CloudProviderCatalogSchema.parse(value));
}
export function listCloudAccounts(projectId: string) {
  return projectRequest<unknown>(path(projectId) + '/cloud-accounts').then((value) => CloudAccountSchema.array().parse(value));
}
export function createCloudAccount(projectId: string, input: CloudAccountCreate) {
  return projectRequest<unknown>(path(projectId) + '/cloud-accounts', json('POST', CloudAccountCreateSchema.parse(input)))
    .then((value) => CloudAccountSchema.parse(value));
}
export function removeCloudAccount(projectId: string, accountId: string) {
  return projectRequest<void>(path(projectId) + '/cloud-accounts/' + encodeURIComponent(accountId), { method: 'DELETE' });
}
export function validateCloudAccount(projectId: string, accountId: string, region?: string) {
  return projectRequest<unknown>(path(projectId) + '/cloud-accounts/' + encodeURIComponent(accountId) + '/validate',
    json('POST', { ...(region ? { region } : {}) })).then((value) => CloudValidateResponseSchema.parse(value));
}
export function listCloudInstances(projectId: string, accountId: string, region: string) {
  return projectRequest<unknown>(path(projectId) + '/cloud-accounts/' + encodeURIComponent(accountId) + '/instances' + withRegion(region))
    .then((value) => CloudInstanceListSchema.parse(value));
}
export function importCloudTarget(projectId: string, accountId: string, instanceId: string, region: string, input: CloudImportTarget) {
  return projectRequest<unknown>(path(projectId) + '/cloud-accounts/' + encodeURIComponent(accountId) + '/instances/'
    + encodeURIComponent(instanceId) + '/import-target' + withRegion(region), json('POST', CloudImportTargetSchema.parse(input)))
    .then((value) => DeployTargetSchema.parse(value));
}
export function listCloudFirewall(projectId: string, accountId: string, instanceId: string, region: string) {
  return projectRequest<unknown>(path(projectId) + '/cloud-accounts/' + encodeURIComponent(accountId) + '/instances/'
    + encodeURIComponent(instanceId) + '/firewall' + withRegion(region)).then((value) => CloudFirewallListSchema.parse(value));
}
export function ensureCloudFirewall(projectId: string, accountId: string, instanceId: string, region: string, ports: EnsureFirewallPort[]) {
  return projectRequest<unknown>(path(projectId) + '/cloud-accounts/' + encodeURIComponent(accountId) + '/instances/'
    + encodeURIComponent(instanceId) + '/firewall/ensure' + withRegion(region), json('POST', EnsureFirewallPortsRequestSchema.parse({ ports })))
    .then((value) => EnsureFirewallPortsResponseSchema.parse(value));
}