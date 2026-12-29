#!/bin/sh
set -eu

ssh-keygen -A
/usr/sbin/sshd -o AuthenticationMethods=publickey -o PermitRootLogin=no \
    -o AllowUsers=deploy -o DisableForwarding=yes -o SetEnv=PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
su-exec deploy nginx -p /srv/forgekit/.forgekit-nginx/ -c nginx.conf

# 显式传入 dockerd 和 Unix socket，避免入口脚本启用 TCP 监听。
exec dockerd-entrypoint.sh dockerd --host=unix:///var/run/docker.sock
