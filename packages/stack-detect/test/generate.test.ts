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
    expect(dockerfile.content).toContain('FROM node:22-alpine AS build');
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
    expect(dockerfile.content).toContain('FROM python:3.12-slim');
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
    expect(compose.content).toContain('build: ./api');
    expect(compose.content).toContain('build: ./web');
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
