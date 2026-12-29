import { DeployConfigSchema, DeployFilePreviewSchema, type DeployFilePreview, type GeneratedFile, type StackDetection, type StackPackageManager, type StackService } from '@forgekit/contracts';

function installLine(pm: StackPackageManager): string {
  switch (pm) {
    case 'pnpm': return 'corepack enable && if [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile; else pnpm install; fi';
    case 'yarn': return 'corepack enable && yarn install --frozen-lockfile';
    case 'bun': return 'if [ -f bun.lock ] || [ -f bun.lockb ]; then bun install --frozen-lockfile; else bun install; fi';
    default: return 'if [ -f package-lock.json ] || [ -f npm-shrinkwrap.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi';
  }
}

function nodeBuild(service: StackService): string {
  const pm = service.packageManager;
  const image = pm === 'bun' ? 'oven/bun:1-alpine' : 'node:22-alpine';
  // 命令由探测器枚举生成，不拼入项目原始脚本；无 build 的 Node 应用只装依赖。
  const command = service.buildCommand;
  if (command && !/^(?:npm run|pnpm|yarn|bun run) (?:build|generate)(?: && (?:npm run|pnpm|yarn|bun run) export)?$/.test(command)) {
    throw new Error('invalid_stack_build_command');
  }
  return `FROM ${image} AS build
WORKDIR /app
COPY . .
${pm !== 'none' ? 'RUN ' + installLine(pm) + '\n' : ''}${command ? 'RUN ' + command + '\n' : ''}`;
}

function dockerignoreFor(families: string[]): string {
  const base = ['**/node_modules', '**/.git', '**/.forgekit', '**/*.log', '**/.DS_Store', '**/.env', '**/.env.*',
    '**/.npmrc', '**/*.pem', '**/*.key', '**/.pnpm-store', '**/coverage', '**/__pycache__', '**/.venv', '**/venv'];
  if (families.includes('java') || families.includes('rust')) base.push('build', 'target');
  return base.join('\n') + '\n';
}

// 仅 Compose 需要将静态前端封装为容器。
function spaDockerfile(service: StackService): string {
  const out = service.outputDir || 'dist';
  if (out !== '.output/public' && !/^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/.test(out)) throw new Error('invalid_stack_output_dir');
  return `${nodeBuild(service)}FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build --chown=nginx:nginx /app/${out}/ /usr/share/nginx/html/
EXPOSE 80
`;
}

const SPA_NGINX_CONF = `server {
  listen 80;
  server_name _;
  root /usr/share/nginx/html;
  index index.html;
  location = /health { access_log off; return 200 "ok\\n"; }
  location / { try_files $uri $uri/ /index.html; }
}
`;

function nuxtSsrDockerfile(service: StackService): string {
  return `${nodeBuild(service)}FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/.output ./.output
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
`;
}

function nodeBackendDockerfile(service: StackService): string {
  const next = service.frameworks.includes('next');
  const nest = service.frameworks.includes('nestjs');
  // Next 默认构建和 standalone 的启动入口不同，不要求项目修改 next.config。
  const command = next
    ? 'if [ -f .next/standalone/server.js ]; then exec node .next/standalone/server.js; else exec node node_modules/next/dist/bin/next start; fi'
    : nest ? 'exec node dist/main.js'
      : 'if [ -f package.json ] && node -e "process.exit(require(\'./package.json\').scripts?.start ? 0 : 1)"; then exec npm start; else exec node .; fi';
  const prepare = next ? 'RUN if [ -f .next/standalone/server.js ]; then mkdir -p public && cp -R public .next/standalone/ && cp -R .next/static .next/standalone/.next/; fi\n' : '';
  const prune = service.packageManager === 'npm' ? 'RUN npm prune --omit=dev --no-audit --no-fund --ignore-scripts\n' : '';
  return `${nodeBuild(service)}${prepare}${prune}FROM node:22-alpine AS runtime
ENV NODE_ENV=production PORT=${service.containerPort} HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/ ./
USER node
EXPOSE ${service.containerPort}
CMD ${JSON.stringify(['sh', '-c', command])}
`;
}

function goDockerfile(service: StackService): string {
  return `# Go 服务：静态编译后以非 root 运行。
FROM golang:1.24-alpine AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOOS=linux
COPY . .
RUN go mod download
RUN go build -trimpath -ldflags="-s -w" -o /server .
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /server /server
EXPOSE ${service.containerPort}
ENTRYPOINT ["/server"]
`;
}

function javaDockerfile(service: StackService): string {
  const gradle = service.packageManager === 'gradle';
  const build = gradle
    ? 'if [ -f gradlew ]; then sh gradlew --no-daemon build; else gradle --no-daemon build; fi'
    : 'mvn -B -DskipTests package';
  // Gradle 常同时输出 *-plain.jar，拒绝猜测多个可执行 JAR 的入口。
  const output = gradle ? 'build/libs' : 'target';
  return `FROM ${gradle ? 'gradle:8-jdk21' : 'maven:3.9-eclipse-temurin-21'} AS build
WORKDIR /src
COPY . .
RUN ${build}
RUN jar="$(find ${output} -maxdepth 1 -type f -name '*.jar' ! -name '*-plain.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar')" && cp "$jar" /app.jar
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app.jar /app/app.jar
USER 10001
EXPOSE ${service.containerPort}
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
`;
}

function pythonDockerfile(service: StackService, existing: ReadonlySet<string>): string {
  const django = service.frameworks.includes('django');
  const asgi = service.frameworks.includes('fastapi');
  const module = django ? [...existing].find(p => /^[a-zA-Z_]\w*\/wsgi\.py$/.test(p))?.split('/')[0] ?? 'config' : 'app';
  const command = asgi
    ? ['uvicorn', 'main:app', '--host', '0.0.0.0', '--port', '8000']
    : ['gunicorn', '--bind', '0.0.0.0:8000', django ? module + '.wsgi:application' : 'app:app'];
  const source = service.buildCommand === 'pip install .' ? '.' : '-r requirements.txt';
  return `FROM python:3.12-slim AS build
WORKDIR /app
COPY . .
RUN python -m venv /venv && /venv/bin/pip install --no-cache-dir ${source} ${asgi ? 'uvicorn' : 'gunicorn'}
FROM python:3.12-slim
ENV PATH="/venv/bin:$PATH" PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
RUN useradd -r -u 10001 appuser
COPY --from=build /venv /venv
COPY --chown=appuser:appuser . .
USER appuser
EXPOSE ${service.containerPort}
CMD ${JSON.stringify(command)}
`;
}

function phpDockerfile(service: StackService): string {
  const composer = service.packageManager === 'composer';
  const laravel = service.frameworks.includes('laravel');
  const vendor = composer ? `COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
RUN apt-get update && apt-get install -y --no-install-recommends unzip && composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader --no-scripts
` : '';
  const publicRoot = service.outputDir === 'public' ? `RUN a2enmod rewrite && sed -i 's|DocumentRoot /var/www/html|DocumentRoot /var/www/html/public|' /etc/apache2/sites-available/000-default.conf
` : '';
  const writable = laravel ? 'RUN chown -R www-data:www-data storage bootstrap/cache\n' : '';
  return `FROM php:8.3-apache AS base
RUN docker-php-ext-install pdo_mysql mysqli opcache
FROM base AS build
WORKDIR /app
COPY . .
${vendor}FROM base AS runtime
WORKDIR /var/www/html
COPY --from=build /app/ ./
RUN chmod -R u=rwX,go=rX /var/www/html
${publicRoot}${writable}EXPOSE 80
`;
}

function rustDockerfile(service: StackService): string {
  return `FROM rust:1-slim-bookworm AS build
WORKDIR /src
COPY . .
RUN cargo install --path . --root /release && cp /release/bin/* /server
FROM debian:bookworm-slim
COPY --from=build /server /usr/local/bin/app
USER 10001
EXPOSE ${service.containerPort}
ENTRYPOINT ["/usr/local/bin/app"]
`;
}

function containerDockerfile(service: StackService, existing: ReadonlySet<string>): string {
  const f = service.frameworks;
  if (f.includes('nuxt')) return nuxtSsrDockerfile(service);
  if (f.includes('go')) return goDockerfile(service);
  if (f.includes('spring-boot') || f.includes('java')) return javaDockerfile(service);
  if (f.includes('python')) return pythonDockerfile(service, existing);
  if (f.includes('php')) return phpDockerfile(service);
  if (f.includes('rust')) return rustDockerfile(service);
  return nodeBackendDockerfile(service);
}

function composeYaml(app: StackService, web: StackService): string {
  return `# 独立前端 + 后端：前端与后端分别构建，由 Nginx 按路径分流（/ → 前端，/api → 后端）。
services:
  app:
    build: ./${app.path}
    restart: unless-stopped
  web:
    build: ./${web.path}
    restart: unless-stopped
`;
}

/** 已有容器入口不改变其上下文，连 .dockerignore 也交给项目维护。预览不返回用户原文。 */
export function generatePreview(detection: StackDetection, existing: ReadonlySet<string> = new Set()): DeployFilePreview {
  const app = detection.services.find(s => s.role === 'app');
  const web = detection.services.find(s => s.role === 'frontend');
  if (!app) throw new Error('missing_stack_app');
  const files: GeneratedFile[] = [];
  const add = (path: string, content: string, keep = existing.has(path)) => {
    files.push({ path, content: keep ? '' : content, existing: keep });
  };
  const addContext = (service: StackService) => {
    const prefix = service.path ? service.path + '/' : '';
    const dockerfile = prefix + 'Dockerfile';
    if (existing.has(dockerfile) || dockerfile === detection.files.dockerfile) {
      add(dockerfile, '', true);
      return;
    }
    const spa = service.role === 'frontend' && service.outputDir !== '';
    const paths = prefix ? new Set([...existing].filter(p => p.startsWith(prefix)).map(p => p.slice(prefix.length))) : existing;
    add(dockerfile, spa ? spaDockerfile(service) : containerDockerfile(service, paths));
    if (spa) add(prefix + 'nginx.conf', SPA_NGINX_CONF);
    add(prefix + '.dockerignore', dockerignoreFor(service.frameworks));
  };
  const { mode } = detection;
  const composeFile = detection.files.compose ?? 'compose.yaml';
  if (mode === 'compose') {
    if (detection.files.compose) {
      add(composeFile, '', true);
    } else {
      if (!web || ![app, web].every(s => /^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/.test(s.path))) throw new Error('invalid_stack_split');
      addContext(app);
      addContext(web);
      add(composeFile, composeYaml(app, web));
    }
  } else if (mode === 'container') {
    addContext(app);
  }
  // staticDir 是代理的相对路径，Nuxt 的隐藏构建目录仅作构建提示。
  const config = DeployConfigSchema.parse({
    composeFile, service: 'app', frontendService: web ? 'web' : '', frontendPort: web?.containerPort ?? 80,
    containerPort: app.containerPort, healthPath: app.healthPath, proxyPrefix: '/api',
    staticDir: mode === 'static' && !app.outputDir.startsWith('.') ? app.outputDir : '',
  });
  return DeployFilePreviewSchema.parse({ mode, config, files });
}

export const GENERATED_SPA_NGINX_CONF = SPA_NGINX_CONF;
