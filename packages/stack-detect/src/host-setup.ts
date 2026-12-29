import { DeployBasePathSchema, SshUserSchema, HostSetupDistroSchema, HostSetupMirrorSchema, HostSetupPlanSchema, type HostSetupDistro, type HostSetupMirror, type HostSetupPlan, type HostSetupStep } from '@forgekit/contracts';

/** POSIX 单引号转义；命令中的变量代入在远端 sh 内求值，输入一律转义。 */
export function shQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export interface OsRelease {
  id: string;
  name: string;
  versionId: string;
  codename: string;
}

export function parseOsRelease(text: string): OsRelease {
  const fields: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    fields[key] = value;
  }
  return { id: (fields.ID ?? fields.id ?? '').toLowerCase(), name: fields.NAME ?? '', versionId: fields.VERSION_ID ?? '', codename: fields.VERSION_CODENAME ?? fields.UBUNTU_CODENAME ?? '' };
}

export function detectDistro(os: OsRelease): HostSetupDistro {
  const id = os.id;
  if (id === 'ubuntu') return 'ubuntu';
  if (id === 'debian') return 'debian';
  if (id === 'centos') return 'centos';
  if (id === 'rocky' || id === 'rocky linux') return 'rocky';
  if (id === 'almalinux' || id === 'alma') return 'almalinux';
  if (id === 'opencloudos' || id === 'tencentos') return 'opencloudos';
  if (id === 'alinux' || id === 'alibaba cloud linux' || id === 'anolis') return 'alinux';
  return 'unknown';
}

/** 只输出 /etc/os-release 原文，远端检测不执行任何命令。 */
export const osReleaseCommand = 'cat /etc/os-release && echo FK_OS_DONE';

export function parseOsReleaseOutput(output: string): OsRelease {
  const text = output.split('FK_OS_DONE')[0] ?? output;
  const release = parseOsRelease(text);
  if (!release.id) throw new Error('host_os_release_invalid');
  return release;
}

const DOCKER_MIRRORS: Record<HostSetupMirror, string> = {
  none: 'https://download.docker.com/linux',
  aliyun: 'https://mirrors.aliyun.com/docker-ce/linux',
  tencent: 'https://mirrors.tencent.com/docker-ce/linux',
  ustc: 'https://mirrors.ustc.edu.cn/docker-ce/linux',
};

// 只信任 Docker 发布密钥。镜像返回的额外公钥不能随主密钥一起被导入。
function signingKey(repo: string, apt: boolean, destination: string) {
  const fingerprint = apt ? '9DC858229FC7DD38854AE2D88D81803C0EBFCD88' : '060A61C51B558A7F742B77AAC52FEB6B621E9F35';
  return `work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
curl --proto '=https' --proto-redir '=https' -fsSL --max-time 60 ${shQuote(repo + '/gpg')} -o "$work/key"
gpg --homedir "$work" --batch --with-colons --show-keys "$work/key" > "$work/keys"
awk -F: '$1=="pub"{count++; primary=1} $1=="fpr" && primary{key=$10; primary=0} END{exit !(count==1 && key=="${fingerprint}")}' "$work/keys"
install -m 0644 "$work/key" ${shQuote(destination)}`;
}

// 分开检测守护进程、CLI 和插件，避免补齐 Compose 时重装已有的引擎。
const missingDocker = `set --
if ! command -v dockerd >/dev/null; then set -- "$@" docker-ce containerd.io; fi
if ! command -v docker >/dev/null; then set -- "$@" docker-ce-cli; fi
if ! docker buildx version >/dev/null 2>&1; then set -- "$@" docker-buildx-plugin; fi
if ! docker compose version --short 2>/dev/null | awk -F. '{sub(/^v/,"",$1); if ($1+0>2 || ($1+0==2 && $2+0>=30)) ok=1} END {exit !ok}'; then
  set -- "$@" docker-compose-plugin
fi
[ "$#" -gt 0 ] || exit 0`;
const pm = 'if command -v dnf >/dev/null; then PM=dnf; else PM=yum; fi';
const aptInstall = 'DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-remove';
const tools = 'ca-certificates python3 tar util-linux coreutils diffutils acl';
const repoTitle = '缺少 Docker 组件时配置签名验证的软件源（已有源优先）';
const installTitle = '补齐 Docker Engine、Buildx 和 Compose 插件';

function aptSteps(distro: 'ubuntu' | 'debian', mirror: string, codename: string): HostSetupStep[] {
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(codename)) throw new Error('host_setup_codename_invalid');
  const repo = mirror + '/' + distro;
  return [
    { id: 'apt_prereq', summary: '检查并补齐主机工具与软件源依赖', command: `set -- ${tools} curl gnupg libcap2-bin mawk
if ! dpkg-query -W -f='\${db:Status-Status}\\n' "$@" > /dev/null 2>&1 || ! command -v nginx >/dev/null; then
  apt-get update -qq
  ${aptInstall} --no-upgrade "$@"
fi` },
    { id: 'docker_repo', summary: repoTitle, command: `${missingDocker}
if [ ! -e /etc/apt/sources.list.d/docker.list ] && [ ! -e /etc/apt/sources.list.d/docker.sources ]; then
  mkdir -p /etc/apt/keyrings
  ${signingKey(repo, true, '/etc/apt/keyrings/forgekit-docker.asc')}
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/forgekit-docker.asc] %s %s stable\\n' "$(dpkg --print-architecture)" ${shQuote(repo)} ${shQuote(codename)} > /etc/apt/sources.list.d/forgekit-docker.list
fi
apt-get update -qq` },
    { id: 'docker_install', summary: installTitle, command: `${missingDocker}
${aptInstall} "$@"` },
  ];
}

function dnfSteps(distro: HostSetupDistro, mirror: string, version: string): HostSetupStep[] {
  const repo = mirror + '/centos';
  // Alibaba Cloud Linux 3 的 $releasever 为 3，实际采用 EL8 ABI。其余使用系统主版本。
  const major = version.split('.')[0];
  const el = distro === 'alinux' && major === '3' ? '8'
    : major && /^(7|8|9|10)$/.test(major) ? major : '$releasever';
  return [
    { id: 'dnf_prereq', summary: '使用 dnf 或 yum 补齐主机工具与软件源依赖', command: `${pm}
set --
for pkg in ${tools} gnupg2 libcap gawk; do rpm -q "$pkg" >/dev/null || set -- "$@" "$pkg"; done
if ! command -v curl >/dev/null; then set -- "$@" curl; fi
if [ "$#" -gt 0 ]; then $PM -y install "$@"; fi` },
    { id: 'docker_repo', summary: repoTitle, command: `${missingDocker}
[ ! -e /etc/yum.repos.d/docker-ce.repo ] || exit 0
${signingKey(repo, false, '/etc/pki/rpm-gpg/forgekit-docker.asc')}
cat > /etc/yum.repos.d/forgekit-docker.repo <<'REPO'
[forgekit-docker-ce-stable]
name=Docker CE Stable
baseurl=${repo}/${el}/$basearch/stable
enabled=1
gpgcheck=1
gpgkey=file:///etc/pki/rpm-gpg/forgekit-docker.asc
REPO` },
    { id: 'docker_install', summary: installTitle, command: `${missingDocker}
${pm}
$PM -y install "$@"` },
    ...(['centos', 'rocky', 'almalinux'].includes(distro) ? [{
      id: 'epel_install', summary: '仅当现有源缺少 Nginx 时启用 EPEL', command: `${pm}
if ! command -v nginx >/dev/null && ! $PM -q list nginx >/dev/null; then $PM -y install epel-release; fi`,
    }] : []),
  ];
}

// 专用配置在部署账号权限下创建；已存在的站点、证书和 Nginx 进程均由原运维流程管理。
const nginxConfig = `set -eu
umask 077
base=$1
prefix="$base/.forgekit-nginx"
mkdir -p "$base"
[ "$(realpath "$base")" = "$base" ] && [ -w "$base" ] || exit 1
for dir in "$prefix" "$prefix/sites" "$prefix/logs"; do
  [ ! -L "$dir" ] || exit 1
  mkdir -p "$dir"
done
[ ! -L "$prefix/nginx.conf" ] || exit 1
if [ ! -e "$prefix/nginx.conf" ]; then
  set -C
  cat > "$prefix/nginx.conf" <<'NGINX'
pid nginx.pid;
error_log stderr;
events {}
http {
    access_log off;
    include /etc/nginx/mime.types;
    client_body_temp_path client;
    proxy_temp_path proxy;
    fastcgi_temp_path fastcgi;
    uwsgi_temp_path uwsgi;
    scgi_temp_path scgi;
    include sites/*.conf;
}
NGINX
fi`;

function serviceSteps(apt: boolean, username: string, basePath: string): HostSetupStep[] {
  const user = shQuote(username);
  const base = shQuote(basePath);
  const prefix = basePath + '/.forgekit-nginx';
  return [
    { id: 'docker_group', summary: '授权部署账号访问 Docker（等同主机管理员权限）', command:
      `id -nG ${user} | tr ' ' '\\n' | grep -qx docker || usermod -aG docker ${user}` },
    { id: 'services_enable', summary: '启用 Docker 并配置开机启动', command:
      'systemctl enable --now docker.service\ndocker info >/dev/null' },
    { id: 'nginx_install', summary: '安装缺失的 Nginx，仅停用本次新装的默认服务', command: `if ! command -v nginx >/dev/null; then
  ${apt ? aptInstall + ' nginx' : pm + '\n  $PM -y install nginx'}
  if [ -d /run/systemd/system ]; then systemctl disable --now nginx.service; fi
fi` },
    { id: 'nginx_config', summary: '以部署账号初始化专用目录，保留原站点与配置', command: `base=${base}
if [ ! -e "$base" ] && [ "$(dirname "$base")" = /srv ]; then
  mkdir -m 0700 "$base"
  chown -h ${user} "$base"
fi
runuser -u ${user} -- sh -c ${shQuote(nginxConfig)} sh "$base"` },
    // nginx -t 同样需要绑定 80。只向部署账号开放副本，不扩大系统 nginx 的权限。
    { id: 'nginx_verify', summary: '仅向部署账号授权 Nginx 低端口校验', command: `base=${base}
if [ ! -f "$base/.forgekit-caddy/settings.json" ] && [ "$(cat /proc/sys/net/ipv4/ip_unprivileged_port_start)" -gt 80 ]; then
  dir=/usr/local/lib/forgekit/nginx-$(id -u ${user})
  mkdir -p "$dir"
  if ! cmp -s /usr/sbin/nginx "$dir/nginx" || ! getcap "$dir/nginx" | grep -q 'cap_net_bind_service=ep'; then
    install -m 0700 /usr/sbin/nginx "$dir/nginx.new"
    setfacl -m u:${username}:rx "$dir/nginx.new"
    setcap cap_net_bind_service=ep "$dir/nginx.new"
    mv -f "$dir/nginx.new" "$dir/nginx"
  fi
fi` },
    { id: 'nginx_enable', summary: '使用部署账号启动专用 Nginx 服务并设置开机自启', command: `base=${base}
prefix="$base/.forgekit-nginx"
unit=forgekit-nginx-$(printf '%s' "$base" | sha256sum | cut -c1-32).service
file=/etc/systemd/system/$unit
[ ! -L "$prefix/nginx.pid" ] || exit 1
if [ ! -f "$file" ] && [ -f "$prefix/nginx.pid" ] && [ -s "$prefix/nginx.pid" ]; then
  pid=$(runuser -u ${user} -- head -c 32 "$prefix/nginx.pid")
  case "$pid" in ''|*[!0-9]*) exit 1 ;; esac
  if runuser -u ${user} -- sh -c 'kill -0 "$1"' sh "$pid"; then exit 0; fi
fi
if [ ! -e "$file" ]; then
  cat > "$file" <<'UNIT'
[Unit]
Description=YKForgeKit Nginx
After=network.target
[Service]
User=${username}
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
ExecStart=/usr/sbin/nginx -p ${prefix}/ -c nginx.conf -g "daemon off;"
Restart=on-failure
[Install]
WantedBy=multi-user.target
UNIT
fi
grep -Fxq 'User=${username}' "$file"
systemctl daemon-reload
systemctl enable --now "$unit"
for i in 1 2 3 4 5; do
  if [ -s "$prefix/nginx.pid" ] && systemctl is-active --quiet "$unit"; then exit 0; fi
  sleep 1
done
exit 1` },
  ];
}

/** 命令来源仅限固定模板，镜像、版本、用户名和路径都必须通过白名单。 */
export function planHostSetup(input: {
  distro: HostSetupDistro; mirror?: HostSetupMirror; username?: string; codename?: string; versionId?: string; basePath?: string;
}): HostSetupPlan {
  const distro = HostSetupDistroSchema.parse(input.distro);
  const mirror = HostSetupMirrorSchema.parse(input.mirror ?? 'none');
  const username = SshUserSchema.parse(input.username ?? 'deploy');
  const basePath = DeployBasePathSchema.parse(input.basePath ?? '/srv/forgekit');
  if (distro === 'unknown') return { distro, mirror, requiresSudo: false,
    steps: [{ id: 'unsupported', summary: '未识别发行版，请手动安装 Docker、Compose 与 Nginx。', command: 'exit 1' }] };
  const source = DOCKER_MIRRORS[mirror];
  const apt = distro === 'ubuntu' || distro === 'debian';
  const packages = apt ? aptSteps(distro, source, input.codename ?? '') : dnfSteps(distro, source, input.versionId ?? '');
  const steps = [...packages, ...serviceSteps(apt, username, basePath)].map(step => ({
    ...step, command: 'set -eu\nexport PATH=/usr/sbin:/usr/bin:/sbin:/bin\n' + step.command,
  }));
  return HostSetupPlanSchema.parse({ distro, mirror, requiresSudo: true, steps });
}

/** 目标禁止直接以 root 登录，仅通过非交互 sudo 运行已审核的脚本。 */
export function hostSetupStepCommand(command: string): string {
  return `sudo -n -- sh -c ${shQuote(command)}`;
}
