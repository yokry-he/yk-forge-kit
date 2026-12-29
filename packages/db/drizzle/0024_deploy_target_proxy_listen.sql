-- V1-4：为部署目标新增自定义 Nginx 监听地址，用于与 BaoTa / 1Panel / OpenResty / 系统 Nginx 共存。
-- proxy_listen 仅在配置后使用；为 NULL 时保持原有默认行为（80 或 Caddy TLS 下的 127.0.0.1:8080）。
-- 值格式为 IPv4:port 或 [IPv6]:port（如 127.0.0.1:18090），由契约 ProxyListenSchema 校验。
-- 旧记录无需回填，NULL 即默认。回退说明见 docs/zh-CN/multistack-deploy.md。
ALTER TABLE `deploy_targets` ADD `proxy_listen` varchar(64);