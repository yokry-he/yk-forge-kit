# V1-4 · 在 Linux 和轻量云主机上发布应用

三种模式共享项目的 SSH 目标、主机公钥固定、构建记录、生产环境变量、发布队列、日志和回滚入口。选择模式前先确认应用如何对外提供 HTTP 服务。

| 场景 | 模式 | 成功构建提供的制品 | 流量入口 |
| --- | --- | --- | --- |
| Vue 等静态站点 | `static`，默认 | 根目录有 index.html 的静态目录 | 现有 current 软链接，可配 [Caddy HTTPS](domain-https.md) |
| HTTP API、SSR 或前后端打包在一起 | `container` | 源码和已有或自动生成的 Dockerfile，或目标配置中的预构建镜像 | Nginx 将请求转到单个容器，可单独托管静态目录 |
| 独立前端、后端及依赖 | `compose` | 已有或自动生成的 Compose 文件及各服务的构建上下文 | Nginx 按路径转发到应用服务和可选前端服务 |

## 本机单管理员模式

仅在可信的非生产环境中设置 API 的 `AUTH_MODE=local` 和控制台的 `VITE_AUTH_MODE=local`。API 在 `NODE_ENV=production` 或 `API_HOST` 不是 `127.0.0.1`、`::1`、`localhost` 之一时拒绝启动本机模式。**能访问本机 API 或控制台代理的进程都能操作所有项目，包括修改远端主机。** 只通过回环地址或受控 SSH 隧道访问，禁止对外开放监听或反向代理。

- 本地管理员可管理云账号、实例导入、防火墙、部署目标和环境变量，触发或取消构建，管理静态预览链接，分析制品并应用推荐配置，准备和预检主机，发布、回滚及管理域名。主机准备仍须核对计划并确认。数据库、Redis、Worker、部署加密密钥和云厂商授权要求不变。
- 可查看主机准备日志和容器日志。构建、部署、域名操作和运行日志的 SSE 直接连接，无需票据。运行日志仍限发起身份读取。
- 成员列表只读。调整成员角色、创建或列出邀请、撤销或兑换邀请码、新手模式的个人 AI 配置与分类、微信和支付宝小程序上传、Android 打包及这些任务的日志票据仍需 OIDC。

首次需要操作人时，API 在 `users` 中幂等创建「本地管理员」（主键 `00000000-0000-4000-8000-000000000001`），供构建、目标、预览链接等外键和审计引用。限流按 `local` 和该 UUID 共享额度。无需新增迁移或回填，不创建外部身份或项目成员关系。切回 OIDC 后按原成员角色授权，无成员项目仍须[显式认领](./legacy-project-claim.md)。回退应用时保留该用户行，避免破坏历史引用。

## 从京东云 LAVM、腾讯云 Lighthouse 或阿里云 SWAS 开始

1. 按[云主机指南](cloud-providers.md)添加并校验账号，选择地域、加载实例，确认实例处于运行中。准备一台专用 Linux 主机和非 root 用户，例如 `deploy`。在实例控制台核对 SSH 公钥，把专用密钥的公钥写入该用户的 authorized_keys。选择「导入为目标」，填入 SSH 地址、端口、公钥、私钥和基础目录。普通 Linux 主机可直接「添加目标」。
2. 在「防火墙规则」放行 TCP 80、443，同步检查操作系统防火墙。SSH 仅允许可信 Worker 出口访问。应用容器端口由 Docker 动态映射到回环地址，无需开放。放行 443 本身不会签发证书。
3. 按下文创建构建。在「部署」中选择成功的 Web 构建，点击「识别技术栈」，核对预览后对导入目标「应用推荐配置」，也可手动编辑。已有发布记录的目标不能更换模式、主机、账号、端口或目录，需要另建目标。静态模式保持[原流程](ssh-deploy.md)。
4. 新主机可先用「一键准备环境」或按下文手动安装，再点击「主机预检」。动态模式会检查目录权限、至少 512 MiB 可用空间、GNU/Linux 工具、Python 3.8+、Docker 守护进程、专用 Nginx 配置与 PID 文件，Compose 模式另检查插件 2.30+。静态手动预检只检查基础工具、目录和 100 MiB 空间。镜像构建常需更多空间，尤其 Docker 数据目录独立挂载时。预检通过不保证实际应用可启动。动态发布和回滚都会重新检查。
5. 在项目环境变量中为 `production` 设置应用所需变量。在「构建」输入下文的来源键，选择成功构建详情里的目标，点击「部署此构建」。在部署日志查看结果。若使用 Caddy，首次发布后按[域名与 HTTPS](domain-https.md)添加域名，完成 A/AAAA 与 TXT 验证。访问根路径和 API，查看「版本与日志」中的容器日志。
6. 第二次发布后可从目标的保留列表选中旧版本，点击回滚并确认。看当前版本、部署日志并实际访问服务确认。健康检查失败时无需手动回滚，旧服务、代理配置和 current 保持原样。首次发布失败没有旧版本可恢复。

## 识别技术栈与应用推荐配置

API 与 Worker 的 `FORGEKIT_ARTIFACT_DIR` 须指向同一批不可变制品，API 只需读权限。分析仅接受本项目已成功且带摘要的 Web（`h5`）构建。外部源码通过下文的 `deploy:source:快照UUID` 导入。分析只读文件清单、依赖和部分配置，不执行项目代码。仅剩静态产物的内置模板可从模板注册表补充技术栈。分析不读取镜像仓库，沿用预构建镜像时请保留原有 `imageRef` 配置。

结果卡显示框架、包管理器、置信度、判断依据、构建命令、产物目录、端口、健康路径和拟生成文件。默认值需要和应用核对，特别是服务必须监听容器内的 0.0.0.0，探活路径须匿名返回 2xx。

| 识别结果 | 默认建议 | 发布前核对 |
| --- | --- | --- |
| Vue、React、Vite、Angular、Svelte、静态 SvelteKit、Astro | 静态 | 核对构建输出目录及入口 index.html |
| Next.js、Nuxt | SSR 容器 3000，`/` | Next 静态导出目录 out，Nuxt generate 通常为 .output/public，识别为导出时建议静态 |
| Node.js、NestJS、Express | 容器 3000，`/health` | 锁文件、build/start 脚本和实际启动文件 |
| Go、Rust | 容器 8080，`/` | Go 根目录 main 包且无需 CGO，Rust 单个可执行文件 |
| Spring Boot（Maven、Gradle） | 容器 8080，`/actuator/health` | JDK 21、可执行 JAR 以及 Actuator 端点 |
| FastAPI、Django、Flask | 容器 8000 | FastAPI 默认 main:app 与 `/health`，Django 和 Flask 核对 WSGI 入口与 `/` |
| Laravel、普通 PHP | 容器 80，`/` | Apache 文档根目录、public、PHP 扩展、目录写权限和 Composer 脚本 |
| 独立前后端目录 | Compose | app 和 web 分别有完整构建上下文与依赖，`/api` 原样转发到 app，其余走 web |

- 「应用推荐配置」会重新分析并替换目标的模式和配置，包括原镜像引用及自定义参数。SSH 连接信息保持不变，应用后仍需单独触发发布。已有发布历史的目标不能换模式。低置信度、工作区共享锁文件、非标准入口或自定义构建请手动配置。
- **源码快照始终禁止静态预览和静态发布。** 静态建议中的命令和目录供构建时参考，应用配置不会执行这些命令。请选择已构建且根目录包含 index.html 的普通静态制品，或自行提供 Dockerfile 走容器发布。
- 根目录已有 Compose 或 Dockerfile 时优先沿用，预览只标注已有文件，不回显源码。已有 Compose 请核对主服务名、前端服务、端口及路由，平台不会推断全部 YAML 语义。缺失入口时，Worker 在校验摘要后仅向本次发布的私有副本排他写入所需的 Dockerfile、.dockerignore、Compose 或前端 Nginx 配置。不会回写源目录或封存制品。发布前先从源码中移除秘密，不能只依赖 .dockerignore。

## 在新 LAVM 上一键准备环境

1. 选择专用的 systemd Linux 主机，确保有可写基础目录，或使用新建的 `/srv/forgekit`。确认专用 Nginx 的监听端口可用。已有 Web 服务时，先按下文设置代理监听地址。使用非 root 部署账号，仅在准备期间由管理员授权非交互 `sudo -n` 执行审阅过的安装命令。此操作会将账号加入 docker 组，[该权限相当于主机管理员](https://docs.docker.com/engine/install/linux-postinstall/)，仅允许可信成员管理目标。
2. 在「主机预检」旁点击「一键准备环境」，选择 Docker CE 软件源。默认 `none` 使用官方源，也可选 `aliyun`、`tencent` 或 `ustc`。选择仅用于配置所需的软件仓库，不更改镜像拉取地址。计划阶段通过固定公钥的 SSH 读取发行版信息、探测 Nginx 和 80 端口，仅展示共存提示与步骤摘要。点击摘要或按 Enter、空格键可展开或收起该步骤的完整命令。
3. 核对主机、软件源和命令，勾选确认再执行。计划凭证与操作者、项目、目标版本和镜像选项绑定，5 分钟内仅能使用一次。Worker 重新探测并比对计划摘要，变化时须重新确认。只执行固定模板生成、参数经过校验和转义的命令，使用 `sudo -n -- sh -c`，不接收客户端脚本。
4. [Ubuntu](https://docs.docker.com/engine/install/ubuntu/) 和 [Debian](https://docs.docker.com/engine/install/debian/) 使用 apt，CentOS、Rocky Linux、AlmaLinux、OpenCloudOS 和 Alibaba Cloud Linux（alinux）使用 dnf/yum 及兼容的 [Docker CE 仓库](https://docs.docker.com/engine/install/centos/)。缺失组件按需安装，已有组件不强制重装。启用 Docker 和专用 Nginx 服务。旧版系统、软件源不可达、包冲突或版本不足时，请手动处理后重新预检。
5. 进度按序号增量读取，只保留步骤、结果和错误码，丢弃远端原始输出。安装结束后 Worker 重新连接，检查 Docker、Compose 和 Nginx，静态目标也做这次完整检查。无论成功或失败都应撤销临时 sudo 授权。失败、断线或超过 10 分钟时先核对远端进程、包管理器和服务状态，再重新查看计划并重试。不会自动卸载已安装的软件。

仅在找不到可用二进制时安装 Nginx。准备脚本不会停用、重启或重载系统或面板服务，也不会改写已有站点。发行版软件包可能自动启动默认服务，安装后请再次核对端口占用。专用服务名为 `forgekit-nginx-<基础目录 SHA-256 前 32 位>.service`，以部署账号运行。需要低端口权限时，专用服务使用 CAP_NET_BIND_SERVICE，校验用的 nginx 副本位于 `/usr/local/lib/forgekit/nginx-<UID>/nginx`，由 root 管理并限制访问。升级系统 Nginx 后重新执行准备以同步校验副本，并安排重启专用服务。已有手动配置时请先核对进程和端口，避免重复启动。

## 与宝塔（BaoTa）、1Panel、OpenResty 或已有 Nginx 共存

保留原入口负责公网域名和 TLS，专用 Nginx 只监听本机空闲端口。流量依次经过原入口、专用 Nginx 和应用容器。平台不会自动接管 80/443、修改面板站点或把建议地址写入目标。

1. 预览准备计划。Worker 只读运行 `nginx -V` 和 `ss` 或 `netstat`，区分主机上的 Nginx 类型与实际监听 80 的进程。若能看到 Caddy 或 Apache 进程名，优先显示该进程。权限不足、容器端口映射或工具缺失时，归属可能不准确。探测失败仍可规划，没有提示也须核对端口。
2. 新建或编辑部署目标，在「代理监听地址（选填）」中填写空闲地址，例如 `127.0.0.1:18090`。保存后重新预览并确认计划，完成准备和主机预检，再发布容器或 Compose 应用。静态发布不使用此字段。每个无绑定域名的默认站点应使用不同的监听地址。
3. 由站点管理员在原入口配置转发。平台提供的 Nginx 示例仅供复制，请替换 `example.com`，已有站点只需相应的代理规则。不要在已由面板托管的同域名下重复创建 `server`。如果 1Panel 的代理运行在独立容器中，其回环地址指向容器自身，应先确认容器到宿主机的受限网络路径。平台不会进入面板容器安装软件。
4. 在目标主机上用 `curl -H 'Host: app.example.com' http://127.0.0.1:18090/.__forgekit_release` 核对版本 UUID，再从公网域名验证应用。共存模式不需要对公网放行 18090。切换失败时核对原入口的上游、专用实例的站点文件和 current，避免把未确认的版本对外提供。

### 宝塔反向代理示例

假设站点为 `app.example.com`，宝塔 Nginx 与专用实例运行在同一宿主机网络。由管理员在该站点的反向代理设置中将目录 `/` 指向 `http://127.0.0.1:18090`，发送域名设为 `$host`。对应的 Nginx 规则如下，面板已生成规则时无需重复添加。

```nginx
location / {
    proxy_pass http://127.0.0.1:18090;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

### 监听地址与自动识别

- `proxyListen` 接受 `IPv4:端口` 或 `[IPv6]:端口`，例如 `[::1]:18090`。端口为 1–65535，不接受主机名、协议、路径或 Nginx 指令。低于 1024 的端口可能需要绑定权限，选择 1024 及以上端口时跳过专用校验副本的 `setcap` 步骤。`0.0.0.0` 和 `[::]` 会监听所有对应地址，探活分别使用 `127.0.0.1` 和 `::1`。共存时优先使用回环地址。
- 未配置时沿用 HTTP 80，启用平台托管的 Caddy 时默认使用 `127.0.0.1:8080`。变更随下一次动态发布或回滚生效。回滚复用历史应用配置，监听地址取目标当前值。恢复旧监听地址须先编辑目标，再发布或回滚，并同步核对原入口。
- 主机准备、预检和发布优先查找 PATH 中的 `nginx`，再尝试系统路径、`/www/server/nginx/sbin/nginx`、`/usr/local/openresty/nginx/sbin/nginx` 等，解析符号链接。1Panel 仅在宿主机有可执行文件时可复用该二进制。校验和重载都指定 `-p <basePath>/.forgekit-nginx/ -c nginx.conf`，配置、站点、PID 和日志目录与面板分开。授权副本只有与当前二进制逐字节相同且可执行时才参与校验。
- 首次生成专用配置时，从 `nginx -V` 的 `--conf-path` 所在目录和 `--prefix/conf` 查找 `mime.types`，再尝试系统、宝塔和 OpenResty 的常见路径，均缺失时写入基础类型映射。检测到 OpenResty 或 Lua 模块后，在编译前缀及常见 Lua 库目录中查找并补充 `lua_package_path`，保留默认搜索路径。已有专用配置不会被覆盖，升级后请由管理员复核其依赖路径。

## 主机与控制面

沿用 [SSH 部署前置配置](ssh-deploy.md)，在 API、Worker 配置相同的主密钥、MySQL 和 Redis。Worker 使用绝对路径 `FORGEKIT_ARTIFACT_DIR`。请隔离构建、控制面和客户主机。只有可信项目成员可以管理动态目标或发布源码。能操作 Docker 守护进程通常意味着能控制该主机，Compose 能指定卷、构建过程及特权选项。使用独立主机或受隔离的专用 daemon，审查制品、镜像来源和依赖，禁止上传凭据、私钥、仓库元数据和不需要的文件。

动态目标使用独立的 Nginx 实例，部署账号须能执行 `docker info`、`nginx`、`python3`、`tar`、`flock`、`df`、`awk` 和 `mv`。不要给 Worker 通用 sudo 或系统 Nginx 的写权限。以部署账号在已授权的基础目录初始化，示例仅用于全新目录。

```sh
base=/srv/forgekit
prefix="$base/.forgekit-nginx"
umask 077
mkdir "$prefix" && mkdir "$prefix/sites" "$prefix/logs" || exit 1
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
nginx -p "$prefix/" -c nginx.conf -t
nginx -p "$prefix/" -c nginx.conf
```

按发行版检查 mime.types 路径。由运维将该启动方式配置为随系统启动，确保 master 与 worker 均使用部署账号。直接 HTTP 模式需要该实例和 SSH 会话下执行校验的 nginx 进程都能绑定 80。仅对 master 授权可能导致首个站点的 nginx -t 报权限错误。初始空配置的预检无法证明 80 可用，建议在新主机首次启动前临时在 http 块中放入 `server { listen 80; return 404; }`，以部署账号校验，成功后移除该测试块。不要与其他服务抢占 80。每个目标一份 UUID 站点配置，发布时使用所有已验证且未撤销的域名。无绑定时使用 default_server，同一监听地址只允许一个默认站点。

需要平台 HTTPS 时，**在动态发布之前**先按 B13 初始化同一基础目录下的 Caddy。发现 `.forgekit-caddy/settings.json` 后，Nginx 默认监听 `127.0.0.1:8080`，80/443 由 Caddy 管理。显式设置的 `proxyListen` 优先。Caddy 使用目标专属主机名反代到 Nginx，动态版本的源码目录不会交给文件服务器。域名变更后重新发布或回滚可同步 Nginx 的 server_name。不要对外开放内部端口。更改代理监听地址后，须重新发布并再次验证域名，才能让平台托管的 Caddy 更新上游。两步之间原地址可能不可用，请提前安排切换。

## 制品与参数

- Docker Runner 的模板构建仍然只生成原有平台制品。动态源码使用可选的 `FORGEKIT_DEPLOY_SOURCE_DIR`，由可信 CI 将经过审核的完整目录只读挂载到 Worker 的 `<源码根>/<项目 UUID>/<快照 UUID>/`。每次用新 UUID，写完后原子移入，禁止原地修改、软链接及硬链接。启用 `FORGEKIT_BUILD_RUNNER=docker`，在构建页填 `deploy:source:快照UUID`。Worker 只封存文件，不在本机执行它们。制品上限 100 MiB、10000 个文件，SSH 上传前重算清单摘要。源码构建禁止静态预览和静态部署。此功能不提供 Git 拉取或浏览器源码上传。
- 单容器可填 `imageRef`，例如 `registry.example.com/team/api:1.4`，生产建议固定 sha256 摘要。主机预先配置只读拉取凭据。仍从成功构建触发以关联项目与审计，可使用已有构建，不要求 Dockerfile。未指定静态目录时只传运行变量，不上传构建文件。Worker 不接受镜像地址里的登录凭据。
- `containerPort` 默认 3000，服务监听 0.0.0.0。健康检查 GET `healthPath` 默认 /health，2xx 通过。单次超时 `healthTimeout` 默认 3 秒，范围 1–10。最多尝试 `healthRetries` 次，默认 10，范围 1–20，间隔 1 秒。独立前端还会检查 /。整段探活时限见下表。
- `composeFile` 默认为 compose.yaml，可用制品内相对路径。主服务 `service` 默认 app，可填 `frontendService` 和 `frontendPort`（默认 80）。不要配置 ports、container_name 或 host 网络，程序会为入口服务发布独立回环端口。依赖只能通过 Compose 内部网络或已配置的外部服务访问。
- 两种动态模式均可用 `staticDir` 指定带 index.html 的静态子目录，例如 dist。它和 frontendService 互斥。分流时 `proxyPrefix` 默认 /api，匹配前缀本身及其子路径，原样保留前缀，其他请求去前端。没有前端时全部转给主服务。只放可公开文件到静态目录。保留路径 `/.__forgekit_release` 用于确认代理切换。
- 变量沿用[环境变量加密](environment-variables.md)，通过私有归档项 .forgekit-env 传输，宿主保存至 `environments/<版本 UUID>/.env`，目录 0700、文件 0600。Docker 模式按原始 NAME=value 单行处理，拒绝换行和 NUL。Compose 用 raw env_file，只注入主应用，覆盖同名配置，不提供构建参数或 Compose 文件插值。不要把应用密钥传给前端。宿主管理员和 Docker 元数据仍能接触运行变量，删除或轮换平台变量不会修改旧版本。
- 每个版本使用 `fk-<版本 UUID>` 容器名或 Compose 项目名。单容器镜像标记为 `forgekit:<版本 UUID>`。旧服务在候选探活、Nginx 配置临时文件替换、nginx -t、reload 和实际版本检查成功之后才停止。代理失败会恢复旧文件并重载，恢复失败时保留现场。回滚复用旧容器、配置和变量，不重建。按成功发布顺序保留 `retention` 个版本（1–50，默认 5），回滚不重排。仅清理已知过期版本，不清除持久卷。数据库等有状态依赖应外置并使用向后兼容的迁移，回滚应用不会回滚数据。部署期间新旧应用可能同时访问依赖。
- 断线、强杀、代理恢复失败或切换后清理失败时，先核对主机 current、Nginx 配置和容器，再重新确认保留版本。删除目标只停用记录并清除平台保存的私钥，不会停止主机服务。主机重启后应检查容器策略和端口，必要时重新回滚到当前保留版本以刷新代理。

## 慢网络下的动态发布

创建或编辑 `container`、`compose` 目标时，可逐项填写整数秒。留空继承 Worker 环境变量，未设置环境变量则用下表默认值。部署参数按目标管理，同一项目可分别设置国内、海外主机。项目的 production 环境变量仅传入应用，不能修改发布时限。静态目标沿用原有逻辑。

| 阶段与字段 | Worker 环境变量 | 默认秒数 | 允许范围 | 超时错误码 |
| --- | --- | ---: | --- | --- |
| 上传、解包和准备配置 `upload` | `DEPLOY_UPLOAD_TIMEOUT_SECONDS` | 300 | 10–1800 | `deploy_upload_timeout` |
| 依赖安装及镜像构建 `build` | `DEPLOY_BUILD_TIMEOUT_SECONDS` | 1800 | 30–7200 | `deploy_build_timeout` |
| 直接拉取镜像 `pull` | `DEPLOY_PULL_TIMEOUT_SECONDS` | 600 | 10–3600 | `deploy_pull_timeout` |
| 启动和发现端口 `start` | `DEPLOY_START_TIMEOUT_SECONDS` | 120 | 5–900 | `deploy_start_timeout` |
| 整段探活 `health` | `DEPLOY_HEALTH_TIMEOUT_SECONDS` | 120 | 5–900 | `deploy_health_timeout` |

首次发布可能同时下载基础镜像、包管理器及项目依赖，构建默认预留 30 分钟。Compose 先拉取没有构建配置且允许拉取的服务镜像，再构建所有含 build 的服务，最后禁止自动拉取和重建并启动。阶段内多个服务共享时限。Dockerfile 的 FROM 下载计入构建。探活仍受单次请求时限和重试次数限制，先耗尽重试会返回 `deploy_health_failed`。超时时检查日志所示阶段和秒数，按需增加该目标时限。下载慢时检查主机网络或启用国内镜像，启动和探活失败则核对应用监听端口及探活路径。

远端总时限为各阶段之和加 180 秒，覆盖锁等待、代理切换和清理。回滚只计启动和探活。Worker 再加 180 秒用于本地准备、连接和终止宽限。默认完整发布的远端上限为 3120 秒，Worker 为 3300 秒。目标锁等待仍为 10 秒，SSH 连接超时 10 秒。远端优先使用 GNU timeout，动态发布在不支持所需选项时改用 Python 3.8+。各阶段由 Python 定时，超时时终止 CLI 及其子进程组，清理候选，旧服务继续承接流量。Docker 守护进程独立管理构建和缓存。如遇断线、外层总超时 `deploy_remote_timeout` 或强杀，尤其在代理切换之后，请先核对主机和实际流量归属。普通连接中断或命令异常仍可返回 `ssh_command_failed`，不据此断定超时。

### 实时日志

部署详情按顺序显示当前阶段、时限和 Docker 构建、拉取、启动的标准输出与错误输出。静默约 20 秒会追加阶段及已用秒数。向上滚动可暂停跟随，滚到底部或勾选自动滚动恢复。复用 `deploy_log_chunks` 和原有 SSE 续传，OIDC 使用一次性票据，本机单管理员免票据。运行中容器的应用日志仍在「版本与日志」单独读取。

Worker 按流拼接完整行，再遮蔽环境秘密、私钥和常见凭据。SSH 诊断、Compose 配置、代理检查和清理命令的原始输出不入库。每行上限 8 KiB，超长行整行替换为提示，避免在秘密中间截断。相邻短行合并为至多 16 KiB 的块。远端输出达到 1 MiB 或 4096 块时提示截断并继续排空，失败时额外保留截断部分末尾至多 20 行。系统步骤和心跳另有 192 KiB 预算。原始程序输出可能含敏感信息，禁止主动打印凭据，脱敏无法防止任意编码或变形泄露。

### 仅本次构建、拉取使用镜像

默认为关闭（`disabled`）。选择国内镜像（`china`）使用下表预设。自定义（`custom`）至少填写一种地址，留空沿用原源。请核验第三方镜像的可信度、连通性与内容，优先用 HTTPS 及固定摘要。URL 最长 256 字符，限 HTTP(S)，不带登录信息、查询、片段、路径穿越或命令字符。镜像地址是公开构建参数，可能出现在构建记录中。

| 自定义字段 | 国内预设 | 构建参数及用途 |
| --- | --- | --- |
| npm | `https://registry.npmmirror.com` | `NPM_CONFIG_REGISTRY`、`PNPM_CONFIG_REGISTRY`、`YARN_REGISTRY`、`YARN_NPM_REGISTRY_SERVER`、`COREPACK_NPM_REGISTRY` |
| pip | `https://pypi.tuna.tsinghua.edu.cn/simple` | `PIP_INDEX_URL` |
| go | `https://goproxy.cn` | `GOPROXY` 自动加 `,direct`，输入时只填 URL |
| apk | `https://mirrors.aliyun.com/alpine` | `APK_MIRROR` 为 Alpine 仓库根目录 |
| apt | `https://mirrors.aliyun.com` | `APT_MIRROR` 为根地址，保留原 Debian、Ubuntu 路径和签名配置 |
| docker | `https://docker.1ms.run` | Docker Hub 拉取前缀，生成文件通过全局 `ARG DOCKER_HUB_PREFIX` 选择基础镜像 |

目标配置了 Docker 镜像源时，先通过 `docker info` 只读检查守护进程。已有加速器或无法确认时记录提示，保留主机行为。确认没有加速器才为 Docker Hub 镜像添加前缀，其他仓库保持原样。镜像引用不含协议，TLS 由 Docker 控制，不会放开不安全仓库、改写 daemon.json 或重启 Docker。

构建参数通过 `docker build` 或 `docker compose build` 的 `--build-arg` 传入，仅在生成文件的对应构建阶段配置软件源，不改主机全局配置。已有 Dockerfile、Compose 文件和锁文件不改写。自有 Dockerfile 须在使用参数的每个阶段声明相应 ARG，并在安装时读取它。给 FROM 加速须在首个 FROM 之前声明 `ARG DOCKER_HUB_PREFIX=` 并使用如 `FROM ${DOCKER_HUB_PREFIX}library/node:22-alpine`。锁定下载地址或包管理器自身配置仍可能优先。出现镜像故障请检查证书、网络和源的可用性，必要时更换或关闭后重试。

以下字段与目标的 mode、config 同级。更新时省略字段保留原值，传 null 清空对应设置。传入 timeouts 或 mirrors 对象将整体替换该字段。

```json
{
  "timeouts": { "build": 2400, "pull": 900 },
  "mirrors": { "preset": "custom", "urls": { "npm": "https://registry.npmmirror.com" } }
}
```

## 示例

以下各例使用独立的构建上下文，应用自行实现 /health。镜像基线需与项目实际版本匹配。制品只保留普通文件内容，依赖执行权限的启动脚本应在 Dockerfile 内显式设置权限，例如 `COPY --chmod=755 entrypoint.sh /entrypoint.sh`。

### Vue + NestJS

根目录放 compose.yaml，web 和 api 各有 package-lock.json。选择 Compose，主服务 app，前端 web，端口分别为 3000 和 80。NestJS 提供 /health 和 /api 下的业务路由，Vue 使用同源 /api。

```yaml
services:
  app:
    build: ./api
    restart: unless-stopped
  web:
    build: ./web
    restart: unless-stopped
  cache:
    image: redis:7-alpine
    restart: unless-stopped
```

web/Dockerfile 可搭配 Vue Router 的 hash 模式。history 模式需额外配置前端 Nginx 的 SPA 回退。

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM nginx:alpine
COPY --from=build /app/dist/ /usr/share/nginx/html/
```

api/Dockerfile 假定编译入口为 dist/main.js。

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
USER node
CMD ["node", "dist/main.js"]
```

### Go

单容器端口 8080，假定根目录为 main 包且不依赖 CGO。

```dockerfile
FROM golang:1.24 AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -o /server .
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /server /server
ENTRYPOINT ["/server"]
```

### Java Spring Boot

端口 8080，启用 Actuator 时可改健康路径为 /actuator/health。示例假定 Maven 产生一个可执行 JAR。

```dockerfile
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY . .
RUN mvn -B package
FROM eclipse-temurin:21-jre
COPY --from=build /src/target/*.jar /app.jar
USER 10001
ENTRYPOINT ["java", "-jar", "/app.jar"]
```

### Python FastAPI

端口 8000，requirements.txt 包含 fastapi 与 uvicorn。

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
USER 10001
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

以上三个后端也可在 Compose 中替换 app 的构建上下文，按实际监听端口调整 containerPort。

## 项目 API

共同前缀为 `/api/v1/projects/:id`。OIDC owner/editor 管理发布，viewer 可读取历史、保留版本和自己的日志会话。预检和发布使用 deploy:run，沿用 deploy-write 限流。目标管理使用 deploy:manage。预检、目标变更、部署、回滚和容器日志请求写入 deploy_audit。

| 方法 | 相对路径 | 说明 |
| --- | --- | --- |
| POST | `/deployments/analyze` | 提交 `{ "buildId": "…" }`，返回 detection 和 preview |
| POST | `/deploy-targets/:targetId/apply-recommendation` | 提交 buildId，返回更新后的目标 |
| POST | `/deploy-targets/:targetId/setup/plan` | 提交 `{ "mirror": "none" }`，返回发行版、提权要求、步骤、planToken 和可选 coexistence 共存信息 |
| POST | `/deploy-targets/:targetId/setup` | 提交相同 mirror、planToken 和 `confirmed: true`，202 返回任务 |
| GET | `/host-setup-jobs/:jobId` | 任务状态、发行版、时间及错误码 |
| GET | `/host-setup-jobs/:jobId/logs?seq=0&limit=500` | 返回大于 seq 的日志数组，单次上限 1000 |
| GET | `/deploy-timeout-defaults` | deploy:read，返回五个阶段的 Worker 默认秒数 |
| GET / POST | `/deploy-targets` | 查询或创建，原 SSH 字段外支持 mode、config、proxyListen、timeouts 和 mirrors |
| PATCH / DELETE | `/deploy-targets/:targetId` | 更新或停用，更新仍需完整 SSH 元数据，私钥可省略。省略 proxyListen 保留原值，传空串或 null 清除 |
| POST | `/deploy-targets/:targetId/preflight` | 空对象，返回 ok 和 errors，队列超时返回 503 |
| GET | `/deploy-targets/:targetId/releases` | 返回保留的原始成功部署，按创建时间倒序 |
| GET / POST | `/deployments` | 最近 100 个任务，或以 buildId 和 deployTargetId 发起发布 |
| GET | `/deployments/:deploymentId` | 任务详情 |
| POST | `/deployments/:deploymentId/rollback` | 用保留列表中的部署 id，空对象，新建回滚任务 |
| GET | `/deployments/:deploymentId/logs` | 已脱敏的发布步骤、动态发布输出、心跳和错误码 |
| POST | `/runtime-log-sessions` | 请求体见下，当前版本最近日志快照 |
| GET / DELETE | `/runtime-log-sessions/:sessionId` | 会话状态或取消 |
| GET | `/runtime-log-sessions/:sessionId/logs` | 按 seq、limit 读取已脱敏日志 |

技术栈分析、应用推荐与主机准备相关的六个接口均要求 `deploy:manage`。四个 POST 共用 deploy-write 限流，两个 GET 共用 runtime-poll 轮询限流。分析记入 build_audit（stack_analyzed），应用配置、查看计划和创建准备任务记入 deploy_audit。计划失效或目标正忙时返回 409，重新检查目标并获取新计划。

```json
{"source":"container","deployTargetId":"00000000-0000-4000-8000-000000000001","lines":200}
```

两种动态模式共用该来源。按目标当前版本推导命令，单容器用 docker logs，Compose 用 docker compose logs，每个服务最近 N 行。沿用[运行日志](runtime-logs.md)的会话配额、每分钟 12 次创建与 120 次轮询、1 MiB 预算、持久化和脱敏边界。仅输出完整行，不持续跟随。重新获取需要新建会话。部署和运行日志在对应详情路径下 GET `/logs/stream` 回放，OIDC 模式须先 POST `/log-stream-ticket` 换取一次性票据。日志脱敏为尽力防护，不能阻止恶意应用对秘密变形或编码后输出。

## 迁移、验证与回退

显式执行 `pnpm --filter @forgekit/db db:migrate`，应用不会自动迁移。0022_multistack_deploy 在 deploy_targets、deployments 上分别增加非空 mode 枚举（static、container、compose，默认 static）和可空 config JSON（空表示模式默认值），旧记录无需回填。目标存默认配置，任务在目标行锁内快照，回滚复制原任务配置。runtime_log_sessions.domain_id 改为可空，空值仅用于容器会话，deploy_target_id 仍必填。原域名外键及删除级联、项目与目标索引、唯一性均不变。保留查询复用目标索引。

先停旧消费者再升级 API、Worker 和控制台，避免旧 Worker 将源码作为静态站点。回退前关闭动态入口、排空任务和短期容器日志会话，保留表列、密钥、镜像、卷和主机配置。旧程序不识别动态目标，不能让它接管这些目标或预览源码快照。优先前向修复，若必须降级，恢复升级前的隔离备份并人工核对主机状态。

验证使用 `pnpm db:migrations:check`、`pnpm build`、`pnpm typecheck`、`pnpm test` 和 `pnpm e2e:typecheck`。CI 的 ssh-deploy-integration 在一次性 Linux runner 上运行静态 sshd 和独立的特权 DinD 主机，后者只暴露回环 SSH，测试真实构建、探活、同域分流、强制失败、日志脱敏和回滚。不应在生产机或共享 runner 上运行特权测试。

### V1-3 增量迁移

`0023_fearless_kingpin` 仅新增两表，无需回填。在停用旧消费者并应用迁移后同步升级 API、Worker 与控制台。内置模板指纹随契约变化，请按[模板变量指南](template-variables.md)核对固定版本。

- `host_setup_jobs` 使用 UUID 主键，项目和目标联合外键在物理删除目标时级联。状态从 pending 进入 running，以 succeeded 或 failed 结束，入队失败也可直接失败。发行版、错误码以及开始和结束时间未知时为 NULL。创建和更新时间默认为当前时间，时间精度为毫秒。项目与创建时间索引用于查询历史，目标与状态索引用于互斥检查。在 READ COMMITTED 事务中锁定目标行，避免同一目标同时准备、发布或修改配置。
- `host_setup_log_chunks` 随任务级联删除。任务 UUID 与从 1 开始的无符号整数 seq 构成主键，在任务行锁内分配序号。stream 为 system、stdout 或 stderr，content 为文本，ts 默认记录当前时间。准备流程只持久化 system 进度。
- 回退时停用新入口并排空准备、发布任务，保留两表即可回退至 V1-2。提前保存自定义目标配置。回退程序不会撤销主机上的软件、服务、docker 组成员或目录权限，需由管理员逐项核查。
- ssh-deploy-integration 还构建生成的 Go 和 Node 镜像，并在 SSH DinD 主机通过容器模式发布 Node。Debian 容器测试覆盖探测、规划、Nginx 安装和重复执行，未覆盖真实 LAVM、各 RPM 系发行版的软件源、完整 Docker 安装及 systemd 重启。

### V1-4 增量迁移

`0024_deploy_target_proxy_listen` 在 `deploy_targets` 增加可空的 `proxy_listen varchar(64)`，保存每个目标的监听地址。默认 NULL 沿用原行为，无需回填。该列不参与唯一性、外键或级联，沿用按目标 ID 的查询和行锁，无新增索引。发布任务不另存此值。

升级前备份并排空准备和部署任务，按上文执行迁移，再升级 API、Worker 和控制台。核对旧目标返回 `proxyListen: null`，新目标可保存、读取和清空地址。降级前排空任务，隔离依赖自定义地址的目标，保留新增列。旧 Worker 只使用默认端口，在确认入口、端口和回滚路径之前不要交给旧 Worker 发布。

### 动态发布设置与截止时间迁移

`0025_deploy_execution_settings` 在 `deploy_targets` 增加可空 JSON 列 `timeouts` 和 `mirrors`，分别保存上表中的阶段秒数覆盖和无凭据镜像预设。默认 NULL 表示全部继承及关闭镜像，历史行无需回填。目标在任务 pending、running 时禁止修改，回滚使用当前目标时限及原版本运行配置。应用技术栈推荐不覆盖这两个字段。

`deployments.deadline_at` 为可空 timestamp(3)，与动态任务进入 running 的状态更新在同一事务写入。未领取、历史和静态记录为 NULL，恢复时 NULL 沿用 updated_at 加 330 秒。超过截止时间另加 60 秒宽限且队列已无活动任务，才标记失联并要求核对主机。三个字段均无新增唯一、外键、级联约束或索引，沿用目标行锁和状态查询。Worker 定期在 Redis 写入五项默认值的短期快照。未配置队列或快照缺失时，表单默认值回退到 API 环境再到内置值。所有 Worker 实例与 API 应保持同一组环境配置。

升级前备份并排空发布任务，执行迁移后同步升级 API、Worker 和控制台。验证旧目标可读、新目标能保存和清空覆盖、日志可续传，故意让候选探活超时并核对旧版本仍在服务。回退前排空新任务，保留新增列，旧 Worker 不支持新时限及镜像。契约变化会更新内置模板指纹，请同步部署生成的模板描述文件。
