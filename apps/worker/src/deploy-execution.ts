import { CHINA_DEPLOY_MIRRORS, DeployMirrorsSchema, type DeployMirrors, type DeployTimeouts } from '@forgekit/contracts';

export const phaseNames = {
  upload: '上传与解包', pull: '拉取镜像', build: '依赖安装与镜像构建', start: '启动容器', health: '健康检查',
  switch: '切换代理', cleanup: '清理发布版本',
};

// 额外预留目标锁、代理重载/恢复和旧版本清理时间，外层看门狗不参与正常的分阶段计时。
export function remoteSeconds(timeouts: DeployTimeouts, rollback: boolean) {
  const { upload, build, pull, start, health } = timeouts;
  return (rollback ? 0 : upload + build + pull) + start + health + 180;
}
export function jobBudgetMs(timeouts: DeployTimeouts, rollback: boolean) {
  // 本地预检、制品摘要/归档、SSH 握手和终止宽限。
  return (remoteSeconds(timeouts, rollback) + 180) * 1000;
}

export function buildMirrors(input?: DeployMirrors | null) {
  const mirrors = DeployMirrorsSchema.parse(input ?? { preset: 'disabled' });
  const urls = mirrors.preset === 'china' ? CHINA_DEPLOY_MIRRORS : mirrors.preset === 'custom' ? mirrors.urls : {};
  const args: Record<string, string> = {};
  if (urls.npm) {
    for (const key of ['NPM_CONFIG_REGISTRY', 'PNPM_CONFIG_REGISTRY', 'YARN_REGISTRY', 'YARN_NPM_REGISTRY_SERVER', 'COREPACK_NPM_REGISTRY']) args[key] = urls.npm;
  }
  if (urls.pip) args.PIP_INDEX_URL = urls.pip;
  if (urls.go) args.GOPROXY = urls.go + ',direct';
  if (urls.apk) args.APK_MIRROR = urls.apk.replace(/\/$/, '');
  if (urls.apt) args.APT_MIRROR = urls.apt.replace(/\/$/, '');
  // 镜像引用不含协议。Docker 守护进程仍负责 TLS 和仓库信任策略。
  const docker = urls.docker?.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return { args, prefix: docker ? docker + '/' : '' };
}
