import { shellQuote } from './ssh-release';

// 部分轻量系统缺少 GNU timeout 或只提供 BusyBox 版本。动态发布本就要求 Python 3.8+。
// 继承 SSH 的 stdin，避免吞掉归档。限时器自身和命令组隔离，超时统一返回 124。
const pythonTimeout = String.raw`
import os, signal, subprocess, sys
child = subprocess.Popen(sys.argv[2:], start_new_session=True)
try:
    sys.exit(child.wait(timeout=int(sys.argv[1].rstrip('s'))))
except subprocess.TimeoutExpired:
    try:
        os.killpg(child.pid, signal.SIGTERM)
        child.wait(timeout=10)
    except subprocess.TimeoutExpired: pass
    except ProcessLookupError: pass
    try: os.killpg(child.pid, signal.SIGKILL)
    except ProcessLookupError: pass
    child.wait()
    sys.exit(124)
`;

// 只组装固定的命令前缀。后续用 "$@" 追加秒数和 argv，不使用 eval。
export function remoteTimer(preflight = false) {
  return `if timeout --signal=TERM --kill-after=10s 1s true >/dev/null 2>&1; then
  set -- timeout${preflight ? '' : ' --signal=TERM --kill-after=10s'}
else
  set -- python3 -I -c ${shellQuote(pythonTimeout)}
fi`;
}
