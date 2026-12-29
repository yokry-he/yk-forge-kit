import { createHash } from 'node:crypto';
import { HostSetupPlanSchema, type HostSetupPlan } from '@forgekit/contracts';
import { diskReader } from './reader.js';
import { detectStack } from './detect.js';
import { generatePreview } from './generate.js';

/** Stack 探测、默认 Dockerfile/Compose 生成与主机环境规划（纯函数，无框架依赖）。 */
export type { SourceEntry, SourceReader } from './reader.js';
export { diskReader, memoryReader } from './reader.js';
export { detectStack } from './detect.js';
export { generatePreview, GENERATED_SPA_NGINX_CONF } from './generate.js';
export {
  shQuote, parseOsRelease, detectDistro, osReleaseCommand, parseOsReleaseOutput, planHostSetup, hostSetupStepCommand,
  hostProbeCommand, parseHostProbeOutput, detectMimeTypesCandidates, detectLuaModule, buildReverseProxySnippet, resolveNginxShell, nginxBinaryCandidates,
  type OsRelease, type HostProbe,
} from './host-setup.js';

/** API 只读预览和 Worker 私有目录使用相同的文件清单及生成规则。 */
export async function analyzeDirectory(directory: string) {
  const reader = await diskReader(directory);
  const entries = await reader.list();
  const detection = await detectStack({ ...reader, list: async () => entries });
  const existing = new Set(entries.filter(entry => entry.type === 'file').map(entry => entry.path));
  return { detection, preview: generatePreview(detection, existing) };
}

/** 规范化字段顺序，执行时重新规划并比较，禁止把请求或缓存内的命令送进 shell。 */
export function hostSetupPlanHash(plan: HostSetupPlan) {
  return createHash('sha256').update(JSON.stringify(HostSetupPlanSchema.parse(plan))).digest('hex');
}
