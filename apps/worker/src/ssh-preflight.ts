import { remoteTimer } from './remote-timeout';
import { DeployBasePathSchema, DeployModeSchema, DeployPreflightSchema, type DeployPreflight } from '@forgekit/contracts';
import { resolveNginxShell } from '@forgekit/stack-detect';
import { SshDeployError } from './ssh-command';
import { shellQuote } from './ssh-release';

// 只输出固定标记，工具版本、目录和 Docker 诊断信息均不回传。
export function preflightCommand(path: string, mode: string) {
  const base = shellQuote(DeployBasePathSchema.parse(path));
  const selected = DeployModeSchema.parse(mode);
  return `set -u
export PATH="$PATH:/usr/local/bin:/usr/sbin:/sbin"
base=${base}
for tool in tar flock ${selected === 'static' ? 'timeout ' : ''}df awk mv; do
  command -v "$tool" >/dev/null 2>&1 || { echo preflight_tools; break; }
done
[ -d "$base" ] && [ -w "$base" ] && [ ! -L "$base" ] || echo preflight_path
df -Pk "$base" 2>/dev/null | awk 'NR==2 && $4>=${selected === 'static' ? 102400 : 524288} {ok=1} END {exit !ok}' || echo preflight_disk
${selected === 'static' ? '' : `python3 -I -c 'import sys; sys.exit(sys.version_info < (3,8))' >/dev/null 2>&1 || echo preflight_tools
${remoteTimer(true)}
"$@" 6s docker info >/dev/null 2>&1 || echo preflight_docker
${selected === 'compose' ? `"$@" 4s docker compose version --short 2>/dev/null | awk -F. '{sub(/^v/,"",$1); if ($1+0>2 || ($1+0==2 && $2+0>=30)) ok=1} END {exit !ok}' || echo preflight_compose` : ''}
prefix="$base/.forgekit-nginx"
${resolveNginxShell}
nginx_bin=$(resolve_nginx 2>/dev/null || true)
# 仅对自动初始化的低端口主机使用专用校验程序。系统升级后拒绝过期的副本。
verify=/usr/local/lib/forgekit/nginx-$(id -u)
nginx_test="$nginx_bin"
if [ -n "$nginx_bin" ] && [ -x "$verify/nginx" ] && cmp -s "$nginx_bin" "$verify/nginx"; then nginx_test="$verify/nginx"; fi
[ -n "$nginx_bin" ] && [ -w "$prefix" ] && [ -w "$prefix/sites" ] && [ -f "$prefix/nginx.pid" ] && [ ! -L "$prefix/sites" ] && [ ! -L "$prefix" ] &&
  python3 -I -c 'import os,sys; pid=int(open(sys.argv[1]).read()); pid>1 or sys.exit(1); os.kill(pid,0)' "$prefix/nginx.pid" >/dev/null 2>&1 &&
  "$@" 4s "$nginx_test" -p "$prefix/" -c nginx.conf -t >/dev/null 2>&1 || echo preflight_nginx`}
echo FK_CHECKED`;
}

export function parsePreflight(output: string): DeployPreflight {
  const errors = output.trim().split('\n');
  if (errors.pop() === 'FK_CHECKED') {
    const result = DeployPreflightSchema.safeParse({ ok: !errors.length, errors });
    if (result.success) return result.data;
  }
  throw new SshDeployError('deploy_remote_result_invalid');
}
