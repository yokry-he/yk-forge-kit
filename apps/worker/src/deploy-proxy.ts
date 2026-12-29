import { BuildIdSchema, DeployConfigSchema, DomainNameSchema, type DeployConfig } from '@forgekit/contracts';
import { nginxBinaryCandidates } from '@forgekit/stack-detect';
import { releaseRoot } from './ssh-release';

export interface ProxySite {
  basePath: string;
  projectId: string;
  targetId: string;
  releaseId: string;
  domains: string[];
  config: DeployConfig;
}

/** 端口只在远端启动后分配。适配器提供站点模板及受锁保护的切换程序。 */
export interface DeployProxy {
  render(site: ProxySite): string;
  program: string;
}
export function nginxSite(site: ProxySite) {
  const root = releaseRoot(site.basePath, site.projectId, site.targetId);
  const id = BuildIdSchema.parse(site.releaseId);
  const names = site.domains.map(host => DomainNameSchema.parse(host));
  const { proxyPrefix, frontendService, staticDir } = DeployConfigSchema.parse(site.config);
  const split = frontendService || staticDir;
  const backend = 'proxy_pass http://127.0.0.1:@BACKEND@;';
  const home = staticDir ? `root ${root}/releases/${id}/${staticDir}; disable_symlinks on; try_files $uri $uri/ /index.html;`
    : frontendService ? 'proxy_pass http://127.0.0.1:@FRONTEND@;' : backend;
  return `server {
  listen @LISTEN@${names.length ? '' : ' default_server'};
  server_name ${names.join(' ') || '_'} fk-${site.targetId}.localhost;
  proxy_http_version 1.1;
  proxy_set_header Host @HOST@;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto @PROTO@;
  location = /.__forgekit_release { return 200 "${id}"; }
  ${split ? `location = ${proxyPrefix} { ${backend} }
  location ^~ ${proxyPrefix}/ { ${backend} }` : ''}
  ${staticDir ? 'location ~ /[.] { deny all; }' : ''}
  location / { ${home} }
}
`;
}

// 同一 Nginx 实例的不同目标共用配置锁。reload 返回只代表信号送达，
// 必须确认新 worker 已实际加载本次版本，才能移动 current 并停旧实例。
export const nginxProxy: DeployProxy = {
  render: nginxSite,
  program: String.raw`
def resolve_nginx():
    # 优先命令路径，再回退服务端候选，最后解析符号链接到真实二进制。
    n = shutil.which('nginx')
    candidates = ([n] if n else []) + ${JSON.stringify(nginxBinaryCandidates)}
    for candidate in candidates:
        if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
            return os.path.realpath(candidate)
    raise RuntimeError('deploy_proxy_failed')

def parse_listen(listen):
    # listen 已由契约校验；这里只解析探活的 host 与 port。
    if listen.startswith('['):
        host, _, port = listen[1:].partition(']:')
    else:
        host, _, port = listen.rpartition(':')
    if host == '0.0.0.0': host = '127.0.0.1'
    elif re.fullmatch('[0:]+', host): host = '::1'
    return host, port

def switch(backend, frontend):
    prefix = base / '.forgekit-nginx'
    site = prefix / 'sites' / (p['targetId'] + '.conf')
    nginx_bin = resolve_nginx()
    nginx = [nginx_bin, '-p', str(prefix) + '/', '-c', 'nginx.conf']
    # nginx -t 也会尝试绑定监听端口。只允许与当前系统二进制一致的授权副本参与校验。
    import filecmp
    verifier = '/usr/local/lib/forgekit/nginx-%d/nginx' % os.getuid()
    test = nginx + ['-t']
    if os.access(verifier, os.X_OK) and filecmp.cmp(nginx_bin, verifier, shallow=False):
        test[0] = verifier
    tls = (base / '.forgekit-caddy/settings.json').is_file()
    custom = p.get('proxyListen')
    if custom:
        listen = custom
        probe_host, port = parse_listen(custom)
    else:
        listen = '127.0.0.1:8080' if tls else '80'
        probe_host, port = ('127.0.0.1', '8080') if tls else ('127.0.0.1', '80')
    text = (p['site'].replace('@BACKEND@', backend).replace('@FRONTEND@', frontend)
            .replace('@LISTEN@', listen)
            .replace('@HOST@', '$http_x_forwarded_host' if tls else '$host')
            .replace('@PROTO@', 'https' if tls else '$scheme'))
    def replace(content):
        tmp = site.with_suffix('.pending')
        tmp.unlink(missing_ok=True)
        tmp.write_text(content)
        os.replace(tmp, site)
    with (prefix / '.reload.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if site.is_symlink(): raise RuntimeError('deploy_proxy_failed')
        previous = site.read_text() if site.exists() else None
        try:
            replace(text)
            run(test)
            run(nginx + ['-s', 'reload'])
            for attempt in range(30):
                if probe(probe_host, port, '/.__forgekit_release', 1, rid): break
                time.sleep(0.1)
            else: raise RuntimeError('deploy_proxy_failed')
            link = root / ('.current-' + p['operation'])
            link.unlink(missing_ok=True)
            link.symlink_to('releases/' + rid)
            os.replace(link, root / 'current')
        except BaseException:
            try:
                if previous is None: site.unlink(missing_ok=True)
                else: replace(previous)
                run(test)
                run(nginx + ['-s', 'reload'])
            except BaseException: raise RuntimeError('deploy_proxy_restore_failed')
            raise RuntimeError('deploy_proxy_failed')
`,
};
