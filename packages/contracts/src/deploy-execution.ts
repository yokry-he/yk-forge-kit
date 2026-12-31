import { z } from 'zod';

// 单位均为秒。health 是整段探活上限，原有 healthTimeout 仍限制单次请求。
export const DEPLOY_TIMEOUT_DEFAULTS = { upload: 300, build: 1800, pull: 600, start: 120, health: 120 };
export const DEPLOY_TIMEOUT_LIMITS = {
  upload: [10, 1800], build: [30, 7200], pull: [10, 3600], start: [5, 900], health: [5, 900],
} as const;
export type DeployPhase = keyof typeof DEPLOY_TIMEOUT_LIMITS;
const seconds = (phase: DeployPhase) => {
  const [min, max] = DEPLOY_TIMEOUT_LIMITS[phase];
  return z.number().int().min(min).max(max);
};
export const DeployTimeoutsSchema = z.strictObject({
  upload: seconds('upload'), build: seconds('build'), pull: seconds('pull'), start: seconds('start'), health: seconds('health'),
});
export type DeployTimeouts = z.infer<typeof DeployTimeoutsSchema>;
const overrides = DeployTimeoutsSchema.partial();

export function resolveDeployTimeouts(input?: Partial<DeployTimeouts> | null,
  env: Readonly<Record<string, string | undefined>> = {}): DeployTimeouts {
  const target = overrides.parse(input ?? {});
  const result = { ...DEPLOY_TIMEOUT_DEFAULTS };
  for (const phase of Object.keys(result) as DeployPhase[]) {
    const key = 'DEPLOY_' + phase.toUpperCase() + '_TIMEOUT_SECONDS';
    const raw = env[key];
    if (raw !== undefined) {
      const value = Number(raw);
      if (!/^[0-9]+$/.test(raw) || !seconds(phase).safeParse(value).success) {
        throw new Error(key + ' 必须是 ' + DEPLOY_TIMEOUT_LIMITS[phase].join('–') + ' 之间的整数秒。');
      }
      result[phase] = value;
    }
    result[phase] = target[phase] ?? result[phase];
  }
  return result;
}

// URL 将作为公开构建参数。拒绝凭据、转义、查询串、路径穿越及 shell / sed 元字符。
const mirrorUrl = z.string().min(1).max(256).refine(value => {
  const match = /^https?:\/\/([a-zA-Z0-9.-]+)(?::([0-9]{1,5}))?((?:\/[a-zA-Z0-9_.-]+)*\/?)$/.exec(value);
  if (!match || match[1]!.split('.').some(part => !part || part.length > 63 || part.startsWith('-') || part.endsWith('-'))) return false;
  if (match[2] && Number(match[2]) === 0 || match[3]!.split('/').some(part => part === '..' || part === '.')) return false;
  try { return new URL(value).hostname === match[1]!.toLowerCase(); } catch { return false; }
}, '请填写不含凭据和查询参数的 HTTP(S) 镜像地址。');
const customUrls = z.strictObject({
  npm: mirrorUrl, pip: mirrorUrl, go: mirrorUrl, apk: mirrorUrl, apt: mirrorUrl,
  // Docker 将第一个带点号或端口的路径段解释为仓库主机。
  docker: mirrorUrl.refine(value => {
    const host = value.split('/')[2] ?? '';
    return host === 'localhost' || /[.:]/.test(host);
  }),
}).partial().refine(urls => Object.values(urls).some(Boolean), '请至少填写一个镜像地址。');
export const DeployMirrorsSchema = z.discriminatedUnion('preset', [
  z.strictObject({ preset: z.literal('disabled') }),
  z.strictObject({ preset: z.literal('china') }),
  z.strictObject({ preset: z.literal('custom'), urls: customUrls }),
]);
export type DeployMirrors = z.infer<typeof DeployMirrorsSchema>;
export const CHINA_DEPLOY_MIRRORS = {
  npm: 'https://registry.npmmirror.com', pip: 'https://pypi.tuna.tsinghua.edu.cn/simple',
  go: 'https://goproxy.cn', apk: 'https://mirrors.aliyun.com/alpine',
  apt: 'https://mirrors.aliyun.com', docker: 'https://docker.1ms.run',
};
export const deployExecutionFields = {
  timeouts: overrides.nullish(), mirrors: DeployMirrorsSchema.nullish(),
};

export const DEPLOY_TIMEOUT_DEFAULTS_KEY = 'forgekit:deploy:timeout-defaults';
