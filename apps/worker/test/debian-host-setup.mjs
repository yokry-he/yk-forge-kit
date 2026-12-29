// 一次性非特权 Debian 12 容器，无主机挂载、不发布端口。仅执行不依赖 systemd/Docker 的真实步骤。
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { detectDistro, osReleaseCommand, parseOsReleaseOutput, planHostSetup, shQuote } from '@forgekit/stack-detect';

const image = 'node:24-bookworm-slim';
const release = parseOsReleaseOutput(execFileSync('docker', ['run', '--rm', image, 'sh', '-c', osReleaseCommand], { encoding: 'utf8' }));
const distro = detectDistro(release);
assert.equal(distro, 'debian');
const plan = planHostSetup({ distro, username: 'node', codename: release.codename, basePath: '/srv/forgekit' });
assert.equal(plan.requiresSudo, true);
const prepare = ['apt_prereq', 'nginx_install', 'nginx_config', 'nginx_verify'].map(id => {
  const step = plan.steps.find(part => part.id === id);
  assert.ok(step, id);
  return 'sh -c ' + shQuote(step.command);
}).join('\n');
const test = `set -eu
prepare() {
${prepare}
}
prepare
prefix=/srv/forgekit/.forgekit-nginx
verify=/usr/local/lib/forgekit/nginx-$(id -u node)/nginx
runuser -u node -- sh -c 'echo "# existing" >> /srv/forgekit/.forgekit-nginx/nginx.conf'
before=$(sha256sum "$prefix/nginx.conf")
inode=$(stat -c %i "$verify")
prepare
[ "$before" = "$(sha256sum "$prefix/nginx.conf")" ]
[ "$inode" = "$(stat -c %i "$verify")" ]
[ -z "$(getcap /usr/sbin/nginx)" ]
if runuser -u nobody -- test -x "$verify"; then exit 1; fi
runuser -u node -- sh -c 'echo "server { listen 80; return 404; }" > /srv/forgekit/.forgekit-nginx/sites/test.conf'
runuser -u node -- "$verify" -p "$prefix/" -c nginx.conf -t
runuser -u node -- "$verify" -p "$prefix/" -c nginx.conf
test -s "$prefix/nginx.pid"
runuser -u node -- /usr/sbin/nginx -p "$prefix/" -c nginx.conf -s quit
`;
execFileSync('docker', ['run', '--rm', '-i', '--sysctl', 'net.ipv4.ip_unprivileged_port_start=1024', image, 'sh', '-s'], {
  input: test, stdio: ['pipe', 'ignore', 'inherit'], timeout: 240000,
});
