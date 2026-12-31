import { remoteTimer } from './remote-timeout';
import { containerProcess } from './container-process';
import { buildMirrors, remoteSeconds } from './deploy-execution';
import { resolveDeployTimeouts, type DeployTimeouts, type DeployMirrors, BuildIdSchema, DeployConfigSchema, DeployModeSchema, ProxyListenFieldSchema } from '@forgekit/contracts';
import { nginxProxy, type DeployProxy, type ProxySite } from './deploy-proxy';
import { releaseRoot, shellQuote } from './ssh-release';
import { SshDeployError } from './ssh-command';

export const containerErrors = ['deploy_upload_timeout', 'deploy_build_timeout', 'deploy_pull_timeout',
  'deploy_start_timeout', 'deploy_health_timeout', 'deploy_remote_timeout', 'deploy_settings_invalid', 'deploy_pull_failed',
  'deploy_build_failed', 'deploy_start_failed', 'deploy_health_failed',
  'deploy_proxy_failed', 'deploy_proxy_restore_failed', 'deploy_cleanup_failed', 'deploy_artifact_invalid',
  'deploy_environment_invalid', 'release_not_retained', 'deploy_execution_failed'];

export function checkContainerResult(output: string) {
  const result = output.trim();
  if (result === 'FK_DEPLOYED') return;
  const code = result.startsWith('FK_ERROR:') ? result.slice(9) : '';
  throw new SshDeployError(containerErrors.includes(code) ? code : 'deploy_remote_result_invalid');
}

interface Release extends ProxySite {
  operation: string;
  mode: 'container' | 'compose';
  rollback: boolean;
  prune: string[];
  timeouts?: DeployTimeouts;
  mirrors?: DeployMirrors | null;
  proxyListen?: string | null;
}
export function containerCommand(input: Release, proxy: DeployProxy = nginxProxy) {
  const root = releaseRoot(input.basePath, input.projectId, input.targetId);
  const timeouts = resolveDeployTimeouts(input.timeouts);
  const payload = {
    timeouts, mirrors: buildMirrors(input.mirrors),
    mode: DeployModeSchema.exclude(['static']).parse(input.mode), operation: BuildIdSchema.parse(input.operation),
    targetId: input.targetId, root, release: BuildIdSchema.parse(input.releaseId), rollback: input.rollback,
    prune: input.prune.map(id => BuildIdSchema.parse(id)), config: DeployConfigSchema.parse(input.config),
    proxyListen: ProxyListenFieldSchema.parse(input.proxyListen) ?? null,
    site: proxy.render(input),
  };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64');
  const program = containerProgram + proxy.program + deployMain;
  return `set -eu; umask 077; export PATH="$PATH:/usr/local/bin:/usr/sbin:/sbin"; mkdir -p -- ${shellQuote(root)}; [ ! -L ${shellQuote(root)} ]; ${remoteTimer()}; exec "$@" ${remoteSeconds(timeouts, input.rollback)}s flock -w 10 ${shellQuote(root + '/.deploy.lock')} python3 -I -c ${shellQuote(program)} ${shellQuote(data)}`;
}

// 与域名发布一致，传输固定程序和受限 JSON。子进程只收 argv，制品和环境经 stdin 传入。
// 旧版本在新服务探活、代理确认和 current 切换完成前始终运行。
export const containerProgram = String.raw`
import base64, fcntl, http.client, json, os, pathlib, re, shutil, signal, subprocess, sys, time
p = json.loads(base64.b64decode(sys.argv[1]))
root = pathlib.Path(p['root'])
base = root.parent
releases, environments = root / 'releases', root / 'environments'
rid, cfg = p['release'], p['config']
site, env = releases / rid, environments / rid
stage = releases / ('.staging-' + p['operation'])
compose = p['mode'] == 'compose'
name = 'fk-' + rid
image = 'forgekit:' + rid
os.umask(0o077)

${containerProcess}

def stack(key, file='.forgekit-compose.json'):
    return ['docker', 'compose', '--env-file', '/dev/null', '-p', 'fk-' + key, '-f', str(releases / key / file)]

def prepare_stack(prefix):
    data = json.loads(run(stack(rid, cfg['composeFile']) + ['config', '--format', 'json'], True))
    services = data['services']
    pulls, builds = [], []
    for key, service in services.items():
        # 后续将服务名作为 CLI 操作数，不允许被解释为选项。
        if key.startswith('-'): raise RuntimeError('deploy_artifact_invalid')
        if 'build' in service: builds.append(key)
        elif service.get('image') and service.get('pull_policy') != 'never':
            service['image'] = mirror_image(service['image'], prefix)
            pulls.append(key)
        if service.get('ports') or service.get('container_name') or service.get('network_mode') == 'host':
            raise RuntimeError('deploy_artifact_invalid')
    def publish(service, port):
        services[service]['ports'] = [{'target': port, 'host_ip': '127.0.0.1', 'protocol': 'tcp'}]
    publish(cfg['service'], cfg['containerPort'])
    if cfg['frontendService']: publish(cfg['frontendService'], cfg['frontendPort'])
    # 原始值仅注入主应用服务，不进构建上下文、镜像参数或 Compose 插值环境。
    app = services[cfg['service']]
    keys = {line.partition('=')[0] for line in (env / '.env').read_text().split('\n') if line}
    app['environment'] = {k: v for k, v in (app.get('environment') or {}).items() if k not in keys}
    app['env_file'] = [{'path': str(env / '.env'), 'format': 'raw'}]
    # 已经解析过的配置再次交给 Compose 时保持字面量。
    (site / '.forgekit-compose.json').write_text(json.dumps(data).replace('$', '$$'))
    return pulls, builds

def port(service, number):
    args = stack(rid) + ['port', service] if compose else ['docker', 'port', name]
    value = run(args + [str(number)], True)
    match = re.fullmatch(r'127\.0\.0\.1:([0-9]{1,5})', value)
    if not match or not 1 <= int(match[1]) <= 65535: raise RuntimeError('deploy_start_failed')
    return match[1]

def probe(host, number, path, timeout, expected=None):
    conn = http.client.HTTPConnection(host, int(number), timeout=timeout)
    try:
        conn.request('GET', path, headers={'Host': 'fk-' + p['targetId'] + '.localhost', 'Connection': 'close'})
        response = conn.getresponse()
        return 200 <= response.status < 300 and (expected is None or response.read(64) == expected.encode())
    except (OSError, http.client.HTTPException): return False
    finally: conn.close()

def stop(key, remove=False, required=True):
    if compose:
        if (releases / key / '.forgekit-compose.json').is_file():
            run(stack(key) + (['down', '--rmi', 'local', '--timeout', '5'] if remove else ['stop', '-t', '5']), required=required)
    else:
        run(['docker'] + (['rm', '-f'] if remove else ['stop', '-t', '5']) + ['fk-' + key], required=required)
        if remove: run(['docker', 'image', 'rm', 'forgekit:' + key], required=required)
    if remove:
        for folder in [releases / key, environments / key]:
            if folder.exists(): shutil.rmtree(folder)

def current():
    link = root / 'current'
    if not link.is_symlink():
        if link.exists(): raise RuntimeError('deploy_artifact_invalid')
        return None
    match = re.fullmatch(r'releases/([0-9a-fA-F-]{36})', os.readlink(link))
    if not match: raise RuntimeError('deploy_artifact_invalid')
    return match[1]
`;

export const deployMain = String.raw`
def deploy():
    old = current()
    for folder in [releases, environments]:
        if folder.is_symlink(): raise RuntimeError('deploy_artifact_invalid')
        folder.mkdir(exist_ok=True)
    if site.is_symlink() or env.is_symlink(): raise RuntimeError('deploy_artifact_invalid')
    if p['rollback'] or old == rid:
        if not (site / '.forgekit-complete').is_file() or not (env / '.env').is_file():
            raise RuntimeError('release_not_retained')
        if not p['rollback']:
            phase('upload')
            shutil.copyfileobj(sys.stdin.buffer, open(os.devnull, 'wb'))
    elif site.exists() or env.exists(): raise RuntimeError('deploy_artifact_invalid')
    step = 'deploy_artifact_invalid'
    created = False
    try:
        if old != rid and not p['rollback']:
            phase('upload')
            stage.mkdir()
            run(['tar', '-xf', '-', '-C', str(stage), '--no-same-owner', '--no-same-permissions'], upload=True)
            if cfg['staticDir'] and not (stage / cfg['staticDir'] / 'index.html').is_file(): raise RuntimeError(step)
            env.mkdir()
            created = True
            os.replace(stage / '.forgekit-env', env / '.env')
            (env / '.env').chmod(0o600)
            os.rename(stage, site)
            flags, prefix = mirror_settings()
            if compose:
                pulls, builds = prepare_stack(prefix)
                if pulls:
                    step = 'deploy_pull_failed'
                    phase('pull')
                    run(stack(rid) + ['pull'] + pulls)
                if builds:
                    step = 'deploy_build_failed'
                    phase('build')
                    run(stack(rid) + ['build'] + flags + builds)
                step = 'deploy_start_failed'
                phase('start')
                run(stack(rid) + ['up', '-d', '--no-build', '--pull', 'never'])
            else:
                if cfg['imageRef']:
                    step = 'deploy_pull_failed'
                    phase('pull')
                    ref = mirror_image(cfg['imageRef'], prefix)
                    run(['docker', 'pull', ref])
                    run(['docker', 'tag', ref, image])
                else:
                    step = 'deploy_build_failed'
                    phase('build')
                    run(['docker', 'build'] + flags + ['-t', image, str(site)])
                step = 'deploy_start_failed'
                phase('start')
                run(['docker', 'run', '-d', '--restart', 'unless-stopped', '--name', name,
                     '--env-file', str(env / '.env'), '-p', '127.0.0.1::' + str(cfg['containerPort']), image])
            (site / '.forgekit-complete').touch()
        else:
            step = 'deploy_start_failed'
            phase('start')
            if p['rollback']: run(stack(rid) + ['start'] if compose else ['docker', 'start', name])
        step = 'deploy_start_failed'
        backend = port(cfg['service'], cfg['containerPort'])
        frontend = port(cfg['frontendService'], cfg['frontendPort']) if cfg['frontendService'] else ''
        step = 'deploy_health_failed'
        phase('health')
        for attempt in range(cfg['healthRetries']):
            if probe('127.0.0.1', backend, cfg['healthPath'], cfg['healthTimeout']) and (not frontend or probe('127.0.0.1', frontend, '/', cfg['healthTimeout'])): break
            if attempt + 1 < cfg['healthRetries']: time.sleep(1)
        else: raise RuntimeError(step)
        step = 'deploy_proxy_failed'
        phase('switch')
        switch(backend, frontend)
    except BaseException as failure:
        signal.setitimer(signal.ITIMER_REAL, 0)
        if str(failure) == 'deploy_proxy_restore_failed': raise
        # 即使 Docker 无响应，失败清理也不能占用剩余的构建预算或盖过原始超时。
        try:
            phase('cleanup')
            signal.setitimer(signal.ITIMER_REAL, 30)
            if current() != rid:
                if created: stop(rid, remove=True, required=False)
                elif p['rollback']: stop(rid, required=False)
        except Exception:
            if isinstance(failure, PhaseTimeout): raise failure
            raise RuntimeError('deploy_cleanup_failed')
        finally: signal.setitimer(signal.ITIMER_REAL, 0)
        if isinstance(failure, PhaseTimeout): raise
        raise RuntimeError(step)
    finally:
        if stage.exists(): shutil.rmtree(stage)
    try:
        phase('cleanup')
        if old and old != rid: stop(old)
        for key in p['prune']:
            if key != rid: stop(key, remove=True)
    except Exception: raise RuntimeError('deploy_cleanup_failed')

def interrupt(*args): raise RuntimeError('deploy_execution_failed')
signal.signal(signal.SIGTERM, interrupt)
signal.signal(signal.SIGHUP, interrupt)
try:
    deploy()
    print('FK_DEPLOYED')
except BaseException as error:
    code = str(error)
    print('FK_ERROR:' + (code if code in ${JSON.stringify(containerErrors)} else 'deploy_execution_failed'))
`;
