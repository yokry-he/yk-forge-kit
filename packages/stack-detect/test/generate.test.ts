import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { detectStack, generatePreview, memoryReader } from '../src/index.js';

async function preview(files: Record<string, string>) {
  const detection = await detectStack(memoryReader(files));
  return generatePreview(detection, new Set(Object.keys(files)));
}

describe('Dockerfile / compose generation', () => {
  it('generates a multi-stage Node backend Dockerfile with a non-root user for NestJS', async () => {
    const result = await preview({ 'package.json': JSON.stringify({ dependencies: { '@nestjs/core': '^11' }, scripts: { build: 'nest build' } }) });
    expect(result.mode).toBe('container');
    expect(result.config).toMatchObject({ containerPort: 3000, healthPath: '/health' });
    const dockerfile = result.files.find(f => f.path === 'Dockerfile')!;
    expect(dockerfile.content).toContain('FROM ${DOCKER_HUB_PREFIX}library/node:22-alpine AS build');
    expect(dockerfile.content).toContain('USER node');
    expect(dockerfile.content).toContain('EXPOSE 3000');
    expect(result.files.some(f => f.path === '.dockerignore')).toBe(true);
  });

  it('generates a distroless Go Dockerfile with CGO disabled', async () => {
    const result = await preview({ 'go.mod': 'module example.com/app\n' });
    const dockerfile = result.files.find(f => f.path === 'Dockerfile')!;
    expect(dockerfile.content).toContain('CGO_ENABLED=0');
    expect(dockerfile.content).toContain('gcr.io/distroless/static-debian12:nonroot');
    expect(dockerfile.content).toContain('ENTRYPOINT ["/server"]');
  });

  it('generates a Python Dockerfile that runs as non-root', async () => {
    const result = await preview({ 'requirements.txt': 'fastapi==0.115\nuvicorn==0.32\n' });
    const dockerfile = result.files.find(f => f.path === 'Dockerfile')!;
    expect(dockerfile.content).toContain('FROM ${DOCKER_HUB_PREFIX}library/python:3.12-slim');
    expect(dockerfile.content).toContain('USER appuser');
    expect(dockerfile.content).toContain('uvicorn');
  });

  it('leaves a static SPA to the host Nginx (no container files)', async () => {
    const result = await preview({ 'package.json': JSON.stringify({ dependencies: { vue: '^3' }, scripts: { build: 'vite build' } }) });
    expect(result.mode).toBe('static');
    expect(result.config).toMatchObject({ staticDir: 'dist' });
    expect(result.files).toEqual([]);
  });

  it('generates a compose file with frontend + backend split and an SPA Nginx config', async () => {
    const result = await preview({
      'web/package.json': JSON.stringify({ dependencies: { vue: '^3' }, scripts: { build: 'vite build' } }),
      'api/package.json': JSON.stringify({ dependencies: { '@nestjs/core': '^11' }, scripts: { build: 'nest build' } }),
    });
    expect(result.mode).toBe('compose');
    expect(result.config).toMatchObject({ composeFile: 'compose.yaml', service: 'app', frontendService: 'web', proxyPrefix: '/api' });
    const compose = result.files.find(f => f.path === 'compose.yaml')!;
    expect(compose.content).toContain('context: ./api');
    expect(compose.content).toContain('context: ./web');
    expect(compose.content.match(/args: [*]build-args/g)).toHaveLength(2);
    expect(compose.content).not.toContain('environment:');
    for (const key of ['NPM_CONFIG_REGISTRY', 'PNPM_CONFIG_REGISTRY', 'COREPACK_NPM_REGISTRY', 'YARN_REGISTRY',
      'YARN_NPM_REGISTRY_SERVER', 'PIP_INDEX_URL', 'GOPROXY', 'APK_MIRROR', 'APT_MIRROR', 'DOCKER_HUB_PREFIX']) {
      expect(compose.content).toContain('  - ' + key + '\n');
    }
    expect(compose.content).not.toContain('ports:');
    const webDockerfile = result.files.find(f => f.path === 'web/Dockerfile')!;
    expect(webDockerfile.content).toContain('nginx:1.27-alpine');
    const webNginx = result.files.find(f => f.path === 'web/nginx.conf')!;
    expect(webNginx.content).toContain('try_files');
    expect(result.files.find(f => f.path === 'api/Dockerfile')).toBeTruthy();
  });

  it('marks existing files and never overwrites them', async () => {
    const result = await preview({ 'Dockerfile': 'FROM scratch\n', 'package.json': JSON.stringify({ dependencies: { express: '^4' } }) });
    const dockerfile = result.files.find(f => f.path === 'Dockerfile')!;
    expect(dockerfile.existing).toBe(true);
    expect(dockerfile.content).not.toContain('FROM scratch');
  });

  it('snapshots stable template content', async () => {
    const nest = await preview({ 'package.json': JSON.stringify({ dependencies: { '@nestjs/core': '^11' }, scripts: { build: 'nest build' } }) });
    expect(nest.files.find(f => f.path === 'Dockerfile')!.content).toMatchSnapshot();
    const go = await preview({ 'go.mod': 'module x\n' });
    expect(go.files.find(f => f.path === 'Dockerfile')!.content).toMatchSnapshot();
  });
});

describe('镜像参数仅用于构建', () => {
  it.each([
    ['npm', '', 'npm'],
    ['pnpm', '', 'pnpm'],
    ['yarn', '1.22.22', 'classic'],
    ['yarn', '4.5.0', 'berry'],
  ])('%s %s 安装与构建共用指定源，未配置时不注入空值', async (manager, version, variant) => {
    const result = await preview({ 'package.json': JSON.stringify({ packageManager: manager, scripts: { build: 'tsc' } }) });
    const file = result.files[0]!.content;
    expect(file).toContain('ARG APK_MIRROR\nRUN if [ -n "$APK_MIRROR" ]');
    expect(file).toContain('ARG NPM_CONFIG_REGISTRY');
    expect(file.split(' AS runtime')[1]).not.toMatch(/REGISTRY|MIRROR/);
    // 只运行固定模板的安装/构建片段，用 shell 函数记录各版本的变量，无网络和包管理器调用。
    const command = file.split('COPY . .\nRUN ')[1]!.split(/\n(?:FROM|RUN) /)[0]!;
    const stub = `
      corepack() { :; }
      npm() { echo "npm:$NPM_CONFIG_REGISTRY"; }
      pnpm() { test "$COREPACK_NPM_REGISTRY" = "$PNPM_CONFIG_REGISTRY" && echo "pnpm:$PNPM_CONFIG_REGISTRY"; }
      yarn() {
        if [ "$1" = --version ]; then echo "$VERSION";
        elif [ "$VERSION" = 1.22.22 ]; then echo "classic:$YARN_REGISTRY";
        else test -z "$YARN_REGISTRY" && echo "berry:$YARN_NPM_REGISTRY_SERVER"; fi
      }
    `;
    for (const url of ['', 'https://registry.example.org']) {
      const env = { VERSION: version, ...(url ? { NPM_CONFIG_REGISTRY: url } : {}) };
      const output = execFileSync('sh', ['-c', stub + command], { env, encoding: 'utf8' });
      expect(output).toBe((variant + ':' + url + '\n').repeat(2));
    }
  });

  it.each([
    [{ 'go.mod': 'module x' }, 'GOPROXY', 'go mod download'],
    [{ 'requirements.txt': 'flask' }, 'PIP_INDEX_URL', 'pip install'],
    [{ 'composer.json': '{}' }, 'APT_MIRROR', 'apt-get update'],
  ] as const)('安装前在构建阶段声明参数 %s', async (files, key, command) => {
    const file = (await preview(files)).files[0]!.content;
    expect(file).toMatch(/^ARG DOCKER_HUB_PREFIX=\n/);
    const build = file.split(' AS build\n')[1]!.split('\nFROM ')[0]!;
    expect(build).toContain('ARG ' + key);
    expect(build.indexOf('ARG ' + key)).toBeLessThan(build.indexOf(command));
    expect(file).not.toMatch(/ENV .*?(MIRROR|GOPROXY|INDEX_URL)/);
    expect(file.slice(file.lastIndexOf('\nFROM '))).not.toContain('ARG ');
    if (key === 'GOPROXY') expect(file).toContain('FROM gcr.io/distroless/');
    if (key === 'APT_MIRROR') {
      expect(build).toContain('*.sources');
      expect(build).toContain('/etc/apt/sources.list');
      expect(file).toContain('FROM ${DOCKER_HUB_PREFIX}library/composer:2 AS composer');
    }
  });
});

describe('模板与实际入口保持一致', () => {
  it('静态 Nuxt 路径仅用于构建提示', async () => {
    const result = await preview({ 'package.json': '{"dependencies":{"nuxt":"4"},"scripts":{"build":"nuxi generate"}}' });
    expect(result).toMatchObject({ mode: 'static', config: { healthPath: '/', staticDir: '' }, files: [] });
  });

  it('无锁且没有 build 脚本的 Node 服务直接启动', async () => {
    const result = await preview({ 'package.json': '{"scripts":{"start":"node index.js"}}', 'index.js': '' });
    const file = result.files[0]!.content;
    expect(file).toContain('npm install');
    expect(file).toContain('npm start');
    expect(file).not.toMatch(/RUN RUN|RUN npm run build|dist\/index/);
  });

  it.each([
    ['Next', { 'package.json': '{"dependencies":{"next":"15"}}' }, 'next start'],
    ['Nuxt', { 'package.json': '{"dependencies":{"nuxt":"4"}}' }, '.output/server/index.mjs'],
    ['Express', { 'package.json': '{"dependencies":{"express":"5"}}' }, 'npm start'],
    ['Maven', { 'pom.xml': '<artifactId>spring-boot</artifactId>' }, 'find target'],
    ['Gradle', { 'build.gradle.kts': 'id("org.springframework.boot")' }, 'find build/libs'],
    ['Flask', { 'requirements.txt': 'flask' }, 'app:app'],
    ['Django', { 'pyproject.toml': 'dependencies = ["Django"]', 'project/wsgi.py': '' }, 'project.wsgi:application'],
    ['PHP', { 'index.php': '' }, 'php:8.3-apache'],
    ['Laravel', { 'composer.json': '{"require":{"laravel/framework":"11"}}' }, 'DocumentRoot /var/www/html/public'],
    ['Rust', { 'Cargo.toml': '[package]\nname = "my-server"' }, 'cargo install --path .'],
  ] as const)('%s 使用多阶段镜像，包含对应入口', async (_name, files, expected) => {
    const result = await preview(files);
    const file = result.files[0]!.content;
    expect(file.match(/^FROM /gm)?.length).toBeGreaterThan(1);
    expect(file).toContain(expected);
    expect(file).not.toContain('RUN RUN');
    expect(file).toContain(`EXPOSE ${result.config.containerPort}`);
    expect(result.files.find(f => f.path === '.dockerignore')?.content).toContain('.env');
  });

  it('Compose 使用每个服务的上下文，保留已有文件', async () => {
    const result = await preview({
      'frontend/package.json': '{"dependencies":{"vite":"6"}}', 'frontend/nginx.conf': 'custom',
      'backend/go.mod': '', 'backend/Dockerfile': 'custom',
    });
    expect(result.files.find(f => f.path === 'compose.yaml')?.content).toMatchSnapshot();
    expect(result.files.filter(f => f.existing)).toEqual([
      { path: 'backend/Dockerfile', existing: true, content: '' },
      { path: 'frontend/nginx.conf', existing: true, content: '' },
    ]);
    expect(result.files.some(f => f.path === 'frontend/.dockerignore')).toBe(true);
    expect(result.files.some(f => f.path === 'backend/.dockerignore')).toBe(false);
  });

  it.each(['compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml'])('沿用 %s，不返回原文或虚构服务文件', async path => {
    const result = await preview({ [path]: 'services: {}' });
    expect(result.config.composeFile).toBe(path);
    expect(result.files).toEqual([{ path, existing: true, content: '' }]);
  });
});
