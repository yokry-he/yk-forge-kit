// 动态发布专用的远端进程管理。阶段共享墙钟预算，包括同一阶段的多条命令和探活重试。
// stdout 只允许本程序写协议帧，第三方进程不继承 SSH 的输出通道。
export const containerProcess = String.raw`
import selectors
active_phase = None
class PhaseTimeout(RuntimeError): pass

def expired(*args):
    raise PhaseTimeout('deploy_' + active_phase + '_timeout')

signal.signal(signal.SIGALRM, expired)
def phase(key):
    global active_phase
    signal.setitimer(signal.ITIMER_REAL, 0)
    active_phase = key
    if key in p['timeouts']:
        signal.setitimer(signal.ITIMER_REAL, p['timeouts'][key])
    try: print('FK_PHASE:' + key, flush=True)
    except BrokenPipeError:
        # 断线后仍要尽力回收候选，禁止继续执行下一正常阶段。
        if key != 'cleanup': raise

def terminate(child):
    # CLI 可能已退出，但其插件或孙进程仍持有管道。宽限后向整个组发送 KILL。
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try: os.killpg(child.pid, sig)
        except ProcessLookupError: break
        if sig == signal.SIGTERM:
            try: child.wait(timeout=2)
            except subprocess.TimeoutExpired: pass
    child.wait()

def forward(child):
    with selectors.DefaultSelector() as selector:
        selector.register(child.stdout, selectors.EVENT_READ, 'stdout')
        selector.register(child.stderr, selectors.EVENT_READ, 'stderr')
        while selector.get_map():
            for key, _ in selector.select():
                chunk = os.read(key.fd, 8192)
                if not chunk: selector.unregister(key.fd)
                else: print('FK_LOG:' + key.data + ':' + base64.b64encode(chunk).decode('ascii'), flush=True)

def run(args, read=False, upload=False, required=True):
    # config、端口、环境、预检、代理和清理的诊断数据不能进入发布日志。
    stream = not read and active_phase in ('build', 'pull', 'start') and not p['rollback']
    child = subprocess.Popen(args, stdin=None if upload else subprocess.DEVNULL, start_new_session=True,
        stdout=subprocess.PIPE if stream or read else subprocess.DEVNULL,
        stderr=subprocess.PIPE if stream else subprocess.DEVNULL)
    try:
        if stream: forward(child)
        out, _ = child.communicate()
    except BaseException:
        terminate(child)
        raise
    if required and child.returncode: raise RuntimeError('command_failed')
    return out.decode().strip() if read else child.returncode

# Compose 的无值 args 会从宿主进程继承，不能把登录环境中的私有源或令牌带进镜像。
for var in ('NPM_CONFIG_REGISTRY', 'PNPM_CONFIG_REGISTRY', 'YARN_REGISTRY', 'YARN_NPM_REGISTRY_SERVER', 'COREPACK_NPM_REGISTRY',
            'PIP_INDEX_URL', 'GOPROXY', 'APK_MIRROR', 'APT_MIRROR', 'DOCKER_HUB_PREFIX'):
    os.environ.pop(var, None)

def mirror_settings():
    args = p['mirrors']['args'].copy()
    prefix = p['mirrors']['prefix']
    if prefix:
        # 只查询正在使用的 daemon。无法确认配置时不替换任何镜像引用。
        try:
            mirrors = json.loads(run(['docker', 'info', '--format', '{{json .RegistryConfig.Mirrors}}'], True))
            if mirrors is not None and not isinstance(mirrors, list): raise ValueError()
            if mirrors:
                print('FK_MIRROR:existing', flush=True)
                prefix = ''
        except (RuntimeError, ValueError) as error:
            if isinstance(error, PhaseTimeout): raise
            print('FK_MIRROR:unknown', flush=True)
            prefix = ''
    if prefix: args['DOCKER_HUB_PREFIX'] = prefix
    flags = []
    for key, value in args.items(): flags.extend(['--build-arg', key + '=' + value])
    return flags, prefix

def mirror_image(ref, prefix):
    if not prefix: return ref
    host, slash, rest = ref.partition('/')
    if slash and host in ('docker.io', 'index.docker.io', 'registry-1.docker.io'): ref = rest
    elif slash and ('.' in host or ':' in host or host == 'localhost'): return ref
    return prefix + ('' if '/' in ref else 'library/') + ref
`;
