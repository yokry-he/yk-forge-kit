# 仅限一次性 Linux CI。使用容器自己的 daemon，不挂载宿主 Docker socket 或工作目录。
FROM docker:28-dind
RUN apk add --no-cache openssh-server nginx python3 curl coreutils tar flock su-exec \
    && flock --version && timeout --version && tar --version && docker compose version \
    && adduser -D -s /bin/sh deploy && passwd -d deploy && addgroup deploy docker \
    && install -d -m 0755 /run/sshd \
    && install -d -o deploy -g deploy -m 0700 /home/deploy/.ssh \
    && install -d -o deploy -g deploy -m 0755 /srv/forgekit /srv/forgekit/.forgekit-nginx \
        /srv/forgekit/.forgekit-nginx/sites /srv/forgekit/.forgekit-nginx/logs /var/log/nginx
COPY nginx.conf /srv/forgekit/.forgekit-nginx/nginx.conf
COPY start.sh /usr/local/bin/start-host
EXPOSE 22
ENTRYPOINT ["/bin/sh", "/usr/local/bin/start-host"]
