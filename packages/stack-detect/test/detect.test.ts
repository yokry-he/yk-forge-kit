import { describe, expect, it } from 'vitest';
import { detectStack, memoryReader } from '../src/index.js';

async function detect(files: Record<string, string>) {
  return detectStack(memoryReader(files));
}

describe('stack detection', () => {
  it('detects a Vue/Vite static SPA', async () => {
    const result = await detect({
      'package.json': JSON.stringify({ dependencies: { vue: '^3.5.0' }, devDependencies: { vite: '^7.0.0', '@vitejs/plugin-vue': '^6.0.0' }, scripts: { build: 'vite build', dev: 'vite' } }),
      'package-lock.json': '{}', 'index.html': '', 'src/main.ts': '',
    });
    expect(result.mode).toBe('static');
    expect(result.packageManager).toBe('npm');
    expect(result.frameworks).toEqual(expect.arrayContaining(['vue', 'vite']));
    expect(result.services[0]).toMatchObject({ containerPort: 80, outputDir: 'dist', healthPath: '/' });
    expect(result.reasons).toEqual(expect.arrayContaining(['framework_vue', 'package_manager_npm']));
  });

  it('detects React via Vite and via Create React App', async () => {
    const vite = await detect({ 'package.json': JSON.stringify({ dependencies: { react: '^19', 'react-dom': '^19' }, devDependencies: { vite: '^7' }, scripts: { build: 'vite build' } }) });
    expect(vite.mode).toBe('static'); expect(vite.services[0].outputDir).toBe('dist');
    const cra = await detect({ 'package.json': JSON.stringify({ dependencies: { react: '^18', 'react-dom': '^18', 'react-scripts': '^5' }, scripts: { build: 'react-scripts build' } }), 'package-lock.json': '{}' });
    expect(cra.mode).toBe('static'); expect(cra.services[0].outputDir).toBe('build');
  });

  it('detects Angular, Svelte+Vite and Astro as static', async () => {
    const angular = await detect({ 'package.json': JSON.stringify({ dependencies: { '@angular/core': '^18' }, scripts: { build: 'ng build' } }) });
    expect(angular.mode).toBe('static'); expect(angular.frameworks).toContain('angular');
    const svelte = await detect({ 'package.json': JSON.stringify({ devDependencies: { svelte: '^5', vite: '^7' }, scripts: { build: 'vite build' } }) });
    expect(svelte.mode).toBe('static'); expect(svelte.frameworks).toContain('svelte');
    const astro = await detect({ 'package.json': JSON.stringify({ dependencies: { astro: '^5' }, scripts: { build: 'astro build' } }) });
    expect(astro.mode).toBe('static'); expect(astro.frameworks).toContain('astro'); expect(astro.services[0].outputDir).toBe('dist');
  });

  it('detects Next SSR and Next static export', async () => {
    const ssr = await detect({ 'package.json': JSON.stringify({ dependencies: { next: '^15', react: '^19' }, scripts: { build: 'next build' } }), 'pnpm-lock.yaml': '' });
    expect(ssr.mode).toBe('container'); expect(ssr.packageManager).toBe('pnpm'); expect(ssr.frameworks).toContain('next');
    expect(ssr.services[0]).toMatchObject({ containerPort: 3000, healthPath: '/' });
    const statik = await detect({ 'package.json': JSON.stringify({ dependencies: { next: '^15' } }), 'next.config.mjs': "export default { output: 'export' }" });
    expect(statik.mode).toBe('static'); expect(statik.services[0].outputDir).toBe('out'); expect(statik.reasons).toContain('next_static_export');
  });

  it('detects Nuxt SSR and Nuxt static generate', async () => {
    const ssr = await detect({ 'package.json': JSON.stringify({ dependencies: { nuxt: '^3' }, scripts: { build: 'nuxt build' } }) });
    expect(ssr.mode).toBe('container'); expect(ssr.frameworks).toContain('nuxt');
    const statik = await detect({ 'package.json': JSON.stringify({ dependencies: { nuxt: '^3' }, scripts: { generate: 'nuxt generate' } }) });
    expect(statik.mode).toBe('static'); expect(statik.services[0].outputDir).toBe('.output/public'); expect(statik.reasons).toContain('nuxt_static_generate');
  });

  it('detects NestJS and Express as container', async () => {
    const nest = await detect({ 'package.json': JSON.stringify({ dependencies: { '@nestjs/core': '^11' }, scripts: { build: 'nest build', 'start:prod': 'node dist/main.js' } }), 'pnpm-lock.yaml': '' });
    expect(nest.mode).toBe('container'); expect(nest.frameworks).toContain('nestjs'); expect(nest.services[0]).toMatchObject({ containerPort: 3000, healthPath: '/health' });
    const express = await detect({ 'package.json': JSON.stringify({ dependencies: { express: '^4' }, scripts: { start: 'node src/index.js' } }), 'package-lock.json': '{}' });
    expect(express.mode).toBe('container'); expect(express.frameworks).toContain('express');
  });

  it('detects Go, Java Spring Boot (Maven/Gradle), Python FastAPI/Django/Flask, PHP and Rust', async () => {
    const go = await detect({ 'go.mod': 'module example.com/app\n\ngo 1.22\n' });
    expect(go).toMatchObject({ mode: 'container', packageManager: 'none' }); expect(go.frameworks).toContain('go'); expect(go.services[0]).toMatchObject({ containerPort: 8080, healthPath: '/' });

    const maven = await detect({ 'pom.xml': '<project><parent><artifactId>spring-boot-starter-parent</artifactId></parent></project>' });
    expect(maven).toMatchObject({ mode: 'container', packageManager: 'maven' }); expect(maven.frameworks).toContain('spring-boot'); expect(maven.services[0].healthPath).toBe('/actuator/health');

    const gradle = await detect({ 'build.gradle': "plugins { id 'org.springframework.boot' }\n" });
    expect(gradle.packageManager).toBe('gradle'); expect(gradle.frameworks).toContain('spring-boot');

    const fastapi = await detect({ 'requirements.txt': 'fastapi==0.115\nuvicorn==0.32\n' });
    expect(fastapi.packageManager).toBe('pip'); expect(fastapi.frameworks).toContain('fastapi'); expect(fastapi.services[0]).toMatchObject({ containerPort: 8000, healthPath: '/health' });

    const django = await detect({ 'requirements.txt': 'Django==5.1\n' });
    expect(django.frameworks).toContain('django');

    const flask = await detect({ 'requirements.txt': 'flask==3.1\n' });
    expect(flask.frameworks).toContain('flask');

    const laravel = await detect({ 'composer.json': JSON.stringify({ require: { 'laravel/framework': '^11' } }) });
    expect(laravel.packageManager).toBe('composer'); expect(laravel.frameworks).toContain('laravel');

    const php = await detect({ 'composer.json': JSON.stringify({}) });
    expect(php.frameworks).toContain('php'); expect(php.reasons).toContain('framework_plain_php');

    const rust = await detect({ 'Cargo.toml': '[package]\nname = "app"\nversion = "0.1.0"\n' });
    expect(rust.packageManager).toBe('cargo'); expect(rust.frameworks).toContain('rust');
  });

  it('detects a frontend + backend monorepo as compose', async () => {
    const result = await detect({
      'web/package.json': JSON.stringify({ dependencies: { vue: '^3' }, scripts: { build: 'vite build' } }),
      'api/package.json': JSON.stringify({ dependencies: { '@nestjs/core': '^11' }, scripts: { build: 'nest build' } }),
    });
    expect(result.mode).toBe('compose');
    expect(result.reasons).toContain('monorepo_split');
    expect(result.services.map(s => [s.path, s.role])).toEqual(expect.arrayContaining([['api', 'app'], ['web', 'frontend']]));
  });

  it('respects an existing Dockerfile and compose file', async () => {
    const withDockerfile = await detect({ 'Dockerfile': 'FROM node:22-alpine\n', 'package.json': JSON.stringify({ dependencies: { express: '^4' } }) });
    expect(withDockerfile.mode).toBe('container'); expect(withDockerfile.files.dockerfile).toBe('Dockerfile'); expect(withDockerfile.reasons).toContain('existing_dockerfile');
    const withCompose = await detect({ 'compose.yaml': 'services: {}\n', 'package.json': JSON.stringify({ dependencies: { express: '^4' } }) });
    expect(withCompose.mode).toBe('compose'); expect(withCompose.files.compose).toBe('compose.yaml'); expect(withCompose.reasons).toContain('existing_compose');
  });

  it('falls back to static for bare index.html and to node otherwise', async () => {
    const html = await detect({ 'index.html': '<html></html>' });
    expect(html.mode).toBe('static'); expect(html.reasons).toContain('no_manifest_static_index');
    const none = await detect({ 'server.cjs': '' });
    expect(none.mode).toBe('container'); expect(none.reasons).toContain('no_manifest_node_fallback'); expect(none.confidence).toBeLessThan(0.3);
  });
});

describe('技术栈识别边界', () => {
  it('Vite 原生项目无需框架，普通 Node 不回显启动脚本', async () => {
    const vite = await detect({ 'package.json': '{"devDependencies":{"vite":"^6"}}', 'yarn.lock': '' });
    expect(vite).toMatchObject({ mode: 'static', frameworks: ['node', 'vite'], packageManager: 'yarn' });
    const node = await detect({
      'package.json': '{"scripts":{"start":"TOKEN=fixture-secret node index.js"}}', 'index.js': '',
    });
    expect(node).toMatchObject({ mode: 'container', frameworks: ['node'], packageManager: 'npm' });
    expect(node.services[0]).toMatchObject({ buildCommand: '', containerPort: 3000, healthPath: '/health' });
    expect(JSON.stringify(node)).not.toContain('fixture-secret');
  });

  it('Angular 浏览器构建目录和 SvelteKit 静态适配器', async () => {
    const angular = await detect({
      'package.json': '{"dependencies":{"@angular/core":"^19"}}',
      'angular.json': JSON.stringify({ projects: { portal: { architect: { build: {
        builder: '@angular-devkit/build-angular:application', options: { outputPath: 'dist/portal' },
      } } } } }),
    });
    expect(angular.services[0]?.outputDir).toBe('dist/portal/browser');
    const svelte = await detect({ 'package.json': '{"devDependencies":{"@sveltejs/kit":"2","@sveltejs/adapter-static":"3"}}' });
    expect(svelte).toMatchObject({ mode: 'static', services: [{ outputDir: 'build', containerPort: 80 }] });
  });

  it('Nuxt 以实际 build 脚本为准，识别静态 preset', async () => {
    const pkg = JSON.stringify({ dependencies: { nuxt: '4' }, scripts: { build: 'nuxt build', generate: 'nuxt generate' } });
    expect((await detect({ 'package.json': pkg })).mode).toBe('container');
    expect((await detect({ 'package.json': pkg, 'nuxt.config.ts': "export default { nitro: { preset: 'static' } }" })).mode).toBe('static');
    const legacy = await detect({ 'package.json': '{"dependencies":{"next":"12"},"scripts":{"build":"next build && next export"}}' });
    expect(legacy.mode).toBe('static');
  });

  it('普通 PHP 可以没有 Composer，Laravel 带 Vite 时按后端处理', async () => {
    expect(await detect({ 'index.php': '' })).toMatchObject({
      mode: 'container', frameworks: ['php'], packageManager: 'none', reasons: ['framework_plain_php'],
    });
    const mixed = await detect({ 'composer.json': '{"require":{"laravel/framework":"11"}}', 'package.json': '{"devDependencies":{"vite":"5"}}' });
    expect(mixed.frameworks).toContain('laravel');
    expect(mixed.services[0]?.containerPort).toBe(80);
  });

  it('子项目锁文件独立于 workspace 根目录，支持 SSR 前端', async () => {
    const split = await detect({
      'package.json': '{"workspaces":["apps/*"]}', 'pnpm-lock.yaml': '',
      'apps/frontend/package.json': '{"dependencies":{"next":"15"}}', 'apps/frontend/yarn.lock': '',
      'apps/backend/package.json': '{"dependencies":{"express":"5"}}', 'apps/backend/package-lock.json': '',
    });
    expect(split.mode).toBe('compose');
    expect(split.services).toMatchObject([
      { role: 'app', packageManager: 'npm', path: 'apps/backend' },
      { role: 'frontend', packageManager: 'yarn', path: 'apps/frontend' },
    ]);
  });

  it('已有容器入口优先级高于纯 HTML 或未知类型兜底', async () => {
    expect(await detect({ Dockerfile: '', 'index.html': '' })).toMatchObject({ mode: 'container', files: { dockerfile: 'Dockerfile' } });
    expect(await detect({ 'docker-compose.yml': '', Dockerfile: '' })).toMatchObject({ mode: 'compose', files: { compose: 'docker-compose.yml' } });
  });
});
