import { StackDetectionSchema, type StackDetection, type StackPackageManager, type StackReason, type StackService } from '@forgekit/contracts';
import type { SourceReader } from './reader.js';

const composeNames = ['compose.yaml', 'compose.yml', 'docker-compose.yaml', 'docker-compose.yml'] as const;
const npmLockfiles = ['package-lock.json', 'npm-shrinkwrap.json'] as const;
const lockManagers: ReadonlyArray<readonly [StackPackageManager, readonly string[]]> = [
  ['pnpm', ['pnpm-lock.yaml', 'pnpm-workspace.yaml']],
  ['yarn', ['yarn.lock']],
  ['bun', ['bun.lock', 'bun.lockb']],
  ['npm', [...npmLockfiles]],
];

interface Analysis {
  frameworks: string[];
  packageManager: StackPackageManager;
  buildCommand: string;
  outputDir: string;
  containerPort: number;
  healthPath: string;
  staticSite: boolean;
  reasons: StackReason[];
}

function readJsonFile(text: string | undefined): Record<string, unknown> | undefined {
  if (text === undefined) return undefined;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  } catch { return undefined; }
}

function depsOf(pkg: Record<string, unknown>): Set<string> {
  const deps = new Set<string>();
  for (const group of [pkg.dependencies, pkg.devDependencies, pkg.peerDependencies]) {
    if (group && typeof group === 'object') for (const key of Object.keys(group)) deps.add(key.toLowerCase());
  }
  return deps;
}

/** 由锁文件与 packageManager 字段推断包管理器，缺省 npm。 */
function nodePackageManager(view: DirView, pkg: Record<string, unknown>): { pm: StackPackageManager; reason: StackReason } {
  for (const [pm, locks] of lockManagers) {
    if (locks.some(view.has)) return { pm, reason: ('package_manager_' + pm) as StackReason };
  }
  const field = typeof pkg.packageManager === 'string' ? pkg.packageManager.toLowerCase() : '';
  if (field.startsWith('pnpm')) return { pm: 'pnpm', reason: 'package_manager_pnpm' };
  if (field.startsWith('yarn')) return { pm: 'yarn', reason: 'package_manager_yarn' };
  if (field.startsWith('bun')) return { pm: 'bun', reason: 'package_manager_bun' };
  return { pm: 'npm', reason: 'package_manager_npm' };
}

function nearestScript(scripts: Record<string, string>, ...names: string[]): string {
  for (const name of names) if (typeof scripts[name] === 'string') return scripts[name]!;
  return '';
}

interface DirView {
  read: (path: string) => Promise<string>;
  has: (name: string) => boolean;
}

function pathIn(dir: string, name: string): string { return dir === '' ? name : `${dir}/${name}`; }

async function analyzeNode(view: DirView, pkg: Record<string, unknown>): Promise<Analysis> {
  const deps = depsOf(pkg);
  const scripts = (pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {}) as Record<string, string>;
  const reasons: StackReason[] = ['manifest_package_json'];
  const { pm, reason } = nodePackageManager(view, pkg);
  reasons.push(reason);
  const base: Omit<Analysis, 'frameworks' | 'staticSite' | 'containerPort' | 'healthPath' | 'outputDir' | 'buildCommand'> = { packageManager: pm, reasons };

  const hasDep = (name: string) => deps.has(name);
  const run = (cmd: string): string => pm === 'pnpm' ? `pnpm ${cmd}` : pm === 'yarn' ? `yarn ${cmd}` : pm === 'bun' ? `bun run ${cmd}` : `npm run ${cmd}`;

  if (hasDep('next')) {
    const frameworks = ['node', 'next'];
    reasons.push('framework_next');
    // 静态导出：next.config 的 output:'export' 或显式 next export 脚本。
    const exportConfig = await hasNextExport(view);
    const legacyExport = nearestScript(scripts, 'export').includes('next export');
    const staticExport = exportConfig || legacyExport || nearestScript(scripts, 'build').includes('next export');
    if (staticExport) {
      reasons.push('next_static_export');
      return { ...base, frameworks, staticSite: true, containerPort: 80, healthPath: '/', outputDir: 'out', buildCommand: legacyExport ? run('build') + ' && ' + run('export') : run('build') };
    }
    return { ...base, frameworks, staticSite: false, containerPort: 3000, healthPath: '/', outputDir: '', buildCommand: run('build') };
  }
  if (hasDep('nuxt') || hasDep('nuxt3')) {
    const frameworks = ['node', 'nuxt'];
    reasons.push('framework_nuxt');
    const generate = nearestScript(scripts, 'generate');
    const build = nearestScript(scripts, 'build');
    // 默认 Nuxt 脚手架可能同时带 build、generate，优先实际构建脚本。
    const isGenerate = (script: string) => /\b(?:nuxt|nuxi)\s+generate\b|--prerender\b/.test(script);
    const config = ['nuxt.config.ts', 'nuxt.config.js', 'nuxt.config.mjs'].find(view.has);
    const staticGenerate = isGenerate(build) || (!build && isGenerate(generate)) ||
      (config && /\b(?:target|preset)\s*:\s*['"]static['"]/.test(await view.read(config)));
    if (staticGenerate) {
      reasons.push('nuxt_static_generate');
      return { ...base, frameworks, staticSite: true, containerPort: 80, healthPath: '/', outputDir: '.output/public', buildCommand: run(build ? 'build' : 'generate') };
    }
    return { ...base, frameworks, staticSite: false, containerPort: 3000, healthPath: '/', outputDir: '', buildCommand: run('build') };
  }
  if (hasDep('@nestjs/core')) {
    reasons.push('framework_nestjs');
    return { ...base, frameworks: ['node', 'nestjs', 'typescript'], staticSite: false, containerPort: 3000, healthPath: '/health', outputDir: 'dist', buildCommand: run('build') };
  }
  if (hasDep('@angular/core')) {
    reasons.push('framework_angular');
    return { ...base, frameworks: ['angular', 'typescript'], staticSite: true, containerPort: 80, healthPath: '/', outputDir: await angularOutput(view), buildCommand: run('build') };
  }
  if (hasDep('@sveltejs/kit')) {
    reasons.push('framework_svelte');
    const adapterStatic = hasDep('@sveltejs/adapter-static');
    return { ...base, frameworks: ['svelte', 'sveltekit'], staticSite: adapterStatic, containerPort: adapterStatic ? 80 : 3000, healthPath: '/', outputDir: adapterStatic ? 'build' : '', buildCommand: run('build') };
  }
  if (hasDep('astro')) {
    reasons.push('framework_astro');
    return { ...base, frameworks: ['astro'], staticSite: true, containerPort: 80, healthPath: '/', outputDir: 'dist', buildCommand: run('build') };
  }
  if (hasDep('express')) {
    reasons.push('framework_express');
    return { ...base, frameworks: ['node', 'express'], staticSite: false, containerPort: 3000, healthPath: '/health',
      outputDir: '', buildCommand: nearestScript(scripts, 'build') ? run('build') : '' };
  }
  for (const framework of ['vue', 'react', 'svelte'] as const) {
    if (!hasDep(framework) && !(framework === 'react' && hasDep('react-dom'))) continue;
    reasons.push(`framework_${framework}`);
    const frameworks = ['node', framework];
    if (hasDep('vite')) {
      reasons.push('framework_vite');
      frameworks.push('vite');
    }
    const outputDir = hasDep('react-scripts') ? 'build' : 'dist';
    return { ...base, frameworks, staticSite: true, containerPort: 80, healthPath: '/', outputDir, buildCommand: run('build') };
  }
  if (hasDep('vite')) {
    reasons.push('framework_vite');
    return { ...base, frameworks: ['node', 'vite'], staticSite: true, containerPort: 80, healthPath: '/', outputDir: 'dist', buildCommand: run('build') };
  }
  // 只返回固定的脚本调用，清单中原始启动命令可能含凭据，不允许插入 Dockerfile。
  return { ...base, frameworks: ['node'], staticSite: false, containerPort: 3000, healthPath: '/health', outputDir: '', buildCommand: nearestScript(scripts, 'build') ? run('build') : '' };
}

// Angular application 构建器默认把浏览器端放在 outputPath/browser 中。
async function angularOutput(view: DirView): Promise<string> {
  if (!view.has('angular.json')) return 'dist';
  type AngularProject = { architect?: { build?: { builder?: string; options?: { outputPath?: unknown } } } };
  const projects = readJsonFile(await view.read('angular.json'))?.projects as Record<string, AngularProject> | undefined;
  const first = Object.entries(projects ?? {})[0];
  if (!first) return 'dist';
  const [name, project] = first;
  const build = project?.architect?.build;
  const output = build?.options?.outputPath;
  const paths = output && typeof output === 'object' ? output as Record<string, unknown> : {};
  const base = typeof output === 'string' ? output : typeof paths.base === 'string' ? paths.base : 'dist/' + name;
  const browser = typeof paths.browser === 'string' ? paths.browser : typeof build?.builder === 'string' && build.builder.endsWith(':application') ? 'browser' : '';
  const path = browser ? base + '/' + browser : base;
  return path.length <= 200 && /^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/.test(path) ? path : 'dist';
}

async function hasNextExport(view: DirView): Promise<boolean> {
  for (const name of ['next.config.js', 'next.config.mjs', 'next.config.cjs', 'next.config.ts']) {
    if (!view.has(name)) continue;
    const text = await view.read(name);
    return /\boutput['"]?\s*:\s*['"]export['"]/.test(text);
  }
  return false;
}

function analyzeGo(): Analysis {
  return {
    frameworks: ['go'], packageManager: 'none', buildCommand: 'CGO_ENABLED=0 go build -o server .',
    outputDir: '', containerPort: 8080, healthPath: '/', staticSite: false,
    reasons: ['manifest_go_mod'],
  };
}

async function analyzeJava(view: DirView, gradle: boolean): Promise<Analysis> {
  const buildFile = gradle ? (view.has('build.gradle') ? 'build.gradle' : 'build.gradle.kts') : 'pom.xml';
  const text = await view.read(buildFile);
  const spring = /spring-boot|springboot|org\.springframework/.test(text ?? '');
  const frameworks = spring ? ['java', 'spring-boot'] : ['java'];
  const reasons: StackReason[] = [gradle ? 'manifest_build_gradle' : 'manifest_pom_xml', gradle ? 'package_manager_gradle' : 'package_manager_maven'];
  if (spring) reasons.push('framework_spring_boot');
  const pkg: Analysis = {
    frameworks, packageManager: gradle ? 'gradle' : 'maven',
    buildCommand: gradle ? (view.has('gradlew') ? 'sh gradlew build' : 'gradle build') : 'mvn -B package',
    outputDir: '', containerPort: 8080, healthPath: spring ? '/actuator/health' : '/', staticSite: false, reasons,
  };
  return pkg;
}

async function analyzePython(view: DirView): Promise<Analysis> {
  const req = view.has('requirements.txt') ? await view.read('requirements.txt') : '';
  const pyproject = view.has('pyproject.toml') ? await view.read('pyproject.toml') : '';
  const reasons: StackReason[] = ['package_manager_pip'];
  if (view.has('requirements.txt')) reasons.push('manifest_requirements_txt');
  if (view.has('pyproject.toml')) reasons.push('manifest_pyproject_toml');
  const frameworks = ['python'];
  const dependencies = req + '\n' + pyproject;
  for (const framework of ['fastapi', 'django', 'flask'] as const) {
    if (dependencies.toLowerCase().includes(framework)) {
      reasons.push(`framework_${framework}`);
      frameworks.push(framework);
      break;
    }
  }
  return { frameworks, packageManager: 'pip',
    buildCommand: view.has('requirements.txt') ? 'pip install -r requirements.txt' : 'pip install .',
    outputDir: '', containerPort: 8000, healthPath: frameworks.includes('fastapi') ? '/health' : '/', staticSite: false, reasons };
}

async function analyzePhp(view: DirView): Promise<Analysis> {
  const composer = view.has('composer.json') ? readJsonFile(await view.read('composer.json')) : undefined;
  const laravel = !!composer?.require && Object.keys(composer.require).includes('laravel/framework');
  const reasons: StackReason[] = composer ? ['manifest_composer_json', 'package_manager_composer'] : [];
  reasons.push(laravel ? 'framework_laravel' : 'framework_plain_php');
  // 发布代理使用 HTTP，Laravel 由 Apache 服务 public 目录，不暴露 FastCGI。
  return {
    frameworks: laravel ? ['php', 'laravel'] : ['php'], packageManager: composer ? 'composer' : 'none',
    buildCommand: composer ? 'composer install --no-dev' : '',
    outputDir: laravel || view.has('public/index.php') ? 'public' : '', containerPort: 80, healthPath: '/', staticSite: false, reasons,
  };
}

function analyzeRust(): Analysis {
  return {
    frameworks: ['rust'], packageManager: 'cargo', buildCommand: 'cargo build --release',
    outputDir: '', containerPort: 8080, healthPath: '/', staticSite: false,
    reasons: ['manifest_cargo_toml', 'package_manager_cargo', 'framework_rust'],
  };
}

async function analyzeDir(view: DirView): Promise<Analysis | null> {
  if (view.has('go.mod')) return analyzeGo();
  if (view.has('pom.xml')) return analyzeJava(view, false);
  if (view.has('build.gradle') || view.has('build.gradle.kts')) return analyzeJava(view, true);
  if (view.has('requirements.txt') || view.has('pyproject.toml')) return analyzePython(view);
  if (view.has('composer.json') || view.has('index.php') || view.has('public/index.php')) return analyzePhp(view);
  if (view.has('Cargo.toml')) return analyzeRust();
  if (view.has('package.json')) {
    const pkg = readJsonFile(await view.read('package.json'));
    if (pkg) return analyzeNode(view, pkg);
  }
  return null;
}

function serviceOf(analysis: Analysis, dir: string, role: 'app' | 'frontend'): StackService {
  return StackDetectionSchema.shape.services.element.parse({
    path: dir, role, frameworks: analysis.frameworks, packageManager: analysis.packageManager,
    buildCommand: analysis.buildCommand, outputDir: analysis.outputDir, containerPort: analysis.containerPort, healthPath: analysis.healthPath,
  });
}

/**
 * 纯、确定性的技术栈探测。只看文件树与清单内容，不做网络或包安装。
 * 已存在的 Dockerfile/Compose 会被尊重并在 files 中报告，生成器从不为它们覆盖。
 */
export async function detectStack(reader: SourceReader): Promise<StackDetection> {
  const entries = await reader.list();
  const files = new Set(entries.filter(e => e.type === 'file').map(e => e.path));
  const dirs = new Set(entries.filter(e => e.type === 'dir').map(e => e.path));

  const existingCompose = composeNames.find(name => files.has(name));
  const existingDockerfile = files.has('Dockerfile') ? 'Dockerfile' : null;

  const viewAt = (dir: string): DirView => ({
    read: (name: string) => reader.read(pathIn(dir, name)),
    has: (name: string) => files.has(pathIn(dir, name)),
  });

  const rootAnalysis = await analyzeDir(viewAt(''));

  // 仅使用受约束的相对路径生成 YAML；支持根目录 workspace 清单以及 apps/web + apps/api。
  const candidates = [...dirs].filter(d => d.length <= 200 && /^(?:(?:apps|packages)\/)?[\w-][\w.-]*$/.test(d)).sort();
  const reasons: StackReason[] = [];
  if (existingCompose) reasons.push('existing_compose');
  if (existingDockerfile) reasons.push('existing_dockerfile');
  let frontend: Analysis | null = null, backend: Analysis | null = null, feDir = '', beDir = '';
  if ((!existingDockerfile || existingCompose) && candidates.length >= 2) {
    for (const dir of candidates) {
      const analysis = await analyzeDir(viewAt(dir));
      if (!analysis) continue;
      const isWeb = analysis.staticSite || analysis.frameworks.some(f => ['next', 'nuxt', 'sveltekit'].includes(f));
      if (!frontend && isWeb) { frontend = analysis; feDir = dir; }
      if (!backend && !isWeb) { backend = analysis; beDir = dir; }
      if (frontend && backend) break;
    }
  }

  if (frontend && backend) {
    return StackDetectionSchema.parse({
      frameworks: [...new Set([...backend.frameworks, ...frontend.frameworks])],
      packageManager: 'none', mode: 'compose',
      services: [serviceOf(backend, beDir, 'app'), serviceOf(frontend, feDir, 'frontend')],
      confidence: 0.72,
      reasons: [...new Set(['monorepo_split', ...reasons, ...backend.reasons, ...frontend.reasons])],
      files: { dockerfile: existingDockerfile, compose: existingCompose ?? null, staticDir: null },
    });
  }

  // 没有语言清单也保留已有容器入口。未知项目的 Node 建议仅作低置信度提示。
  const html = files.has('index.html');
  const app: Analysis = rootAnalysis ?? {
    frameworks: html ? ['static-html'] : reasons.length ? [] : ['node'], packageManager: 'none', buildCommand: '',
    outputDir: '', containerPort: html ? 80 : 3000, healthPath: html ? '/' : '/health', staticSite: html,
    reasons: html ? ['no_manifest_static_index'] : reasons.length ? [] : ['no_manifest_node_fallback'],
  };
  const mode = existingCompose ? 'compose' : existingDockerfile ? 'container' : app.staticSite ? 'static' : 'container';
  return StackDetectionSchema.parse({
    frameworks: app.frameworks, packageManager: app.packageManager, mode,
    services: [serviceOf(app, '', 'app')],
    confidence: existingCompose ? 0.98 : existingDockerfile ? 0.9 : rootAnalysis ? 0.82 : html ? 0.4 : 0.18,
    reasons: [...new Set([...reasons, ...app.reasons])],
    files: { dockerfile: existingDockerfile, compose: existingCompose ?? null, staticDir: mode === 'static' ? app.outputDir : null },
  });
}
