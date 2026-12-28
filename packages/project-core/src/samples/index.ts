import type { ProjectSampleMetadata } from '@forgekit/contracts';
import type { ProjectOptions } from '../types.js';
import { TemplateVariableError, type TemplateProcessingPolicy } from '../template-variables.js';
import { files as company } from './company-site.js';
import { files as operations } from './operations-dashboard.js';
import { files as editorial } from './editorial-blog.js';
import { files as storefront } from './mini-program-storefront.js';
import { files as event } from './h5-event.js';
import { files as desktop } from './desktop-utility.js';

const samples: ProjectSampleMetadata[] = [
  { id: 'company-site', templateId: 'nuxt-site', name: '企业服务官网', description: '服务介绍、公司简介与邮件联系，展示团队的专业能力。', icon: '▤' },
  { id: 'operations-dashboard', templateId: 'vue-admin', name: '运营管理后台', description: '模拟订单、用户与指标，支持替换接口和导出配置。', icon: '▦' },
  { id: 'editorial-blog', templateId: 'nuxt-site', name: '独立编辑博客', description: '真实 Markdown 文章、标签筛选、分页与作者介绍。', icon: '✎' },
  { id: 'mini-program-storefront', templateId: 'uniapp', name: '小程序商品橱窗', description: '商品目录、详情和本地购物车，不含真实支付。', icon: '▱' },
  { id: 'h5-event', templateId: 'vue-web', name: 'H5 活动专题', description: '活动介绍与模拟报名；无补充清单，四项公开配置均须填写。', icon: '◎' },
  { id: 'desktop-utility', templateId: 'tauri-desktop', name: '桌面文字工具', description: '离线文字统计、主题与字号偏好，无新增原生权限。', icon: '◈' },
];
const maps: Record<string, Record<string, string>> = {
  'company-site': company, 'operations-dashboard': operations, 'editorial-blog': editorial,
  'mini-program-storefront': storefront, 'h5-event': event, 'desktop-utility': desktop,
};
export function listProjectSamples(templateId?: string): ProjectSampleMetadata[] {
  return samples.filter(sample => templateId === undefined || sample.templateId === templateId).map(sample => ({ ...sample }));
}
export function validateProjectSample(templateId: string, sampleId?: string | null): void {
  if (sampleId != null && !samples.some(sample => sample.id === sampleId && sample.templateId === templateId)) throw new TemplateVariableError('unsupported_sample');
}
/** Structured platform config is explicitly reviewed; enrichment cannot widen this policy. */
export function sampleProcessingPolicy(sampleId?: string | null): TemplateProcessingPolicy {
  return { jsonFiles: ['**/template-config.json', ...(sampleId === 'desktop-utility' ? ['src-tauri/tauri.conf.json'] : []),
    ...(sampleId === 'mini-program-storefront' ? ['src/manifest.json', 'src/pages.json'] : [])] };
}
function token(path: string): string { return '$M{' + path + '}'; }
function structuredConfig(source: string, changes: (value: Record<string, unknown>) => void): string {
  const value = JSON.parse(source) as Record<string, unknown>;
  changes(value);
  // Only the reviewed full-value sentinel strings are unquoted, never arbitrary user data.
  return JSON.stringify(value, null, 2).replace(/"\$M\{([a-zA-Z.]+)\}"/g, (_match, path: string) => token(path));
}
export function composeProjectSample(base: Record<string, string>, options: ProjectOptions): Record<string, string> {
  validateProjectSample(options.template, options.sampleId);
  if (!options.sampleId) return base;
  const files = { ...base, ...maps[options.sampleId] };
  if (options.template === 'nuxt-site') {
    const blog = options.sampleId === 'editorial-blog';
    files['nuxt.config.ts'] = "import sample from './app/template-config.json'\n" + base['nuxt.config.ts']!
      .replace("siteName: '" + options.name + "'", 'siteName: sample.name').replace("siteUrl: 'https://example.com'", 'siteUrl: sample.url')
      .replace("css: ['~/assets/css/main.css']", "css: ['~/assets/css/main.css'" + (blog ? ", '~/assets/css/editorial.css'" : '') + ']')
      .replace("routes: ['/'", "routes: ['" + (blog ? '/author' : '/services') + "', '/'");
    const nav = blog ? [{ label: '编辑手记', to: '/' }, { label: '文章与标签', to: '/blog' }, { label: '作者', to: '/author' }]
      : [{ label: '首页', to: '/' }, { label: '服务', to: '/services' }, { label: '公司简介', to: '/about' }, { label: '联系', to: '/contact' }];
    files['app/composables/useSite.ts'] = 'export function useSite() { const config = useRuntimeConfig(); return { name: config.public.siteName, url: config.public.siteUrl.replace(/\\/+$/, ""), nav: ' + JSON.stringify(nav) + ' } }\n';
    files['server/routes/sitemap.xml.ts'] = base['server/routes/sitemap.xml.ts']!.replace("const pages = ['/'", "const pages = ['" + (blog ? '/author' : '/services') + "', '/'");
    files['public/robots.txt'] = 'User-agent: *\nAllow: /\n';
    if (blog) {
      for (const path of Object.keys(base)) if (path.startsWith('content/blog/')) delete files[path];
    }
  }
  if (options.sampleId === 'mini-program-storefront') {
    files['src/manifest.json'] = structuredConfig(base['src/manifest.json']!, value => {
      value.name = token('app.name');
      (value['mp-weixin'] as Record<string, unknown>).appid = token('weapp.appId');
      (value['mp-weixin'] as Record<string, unknown>).darkmode = true;
      (value.h5 as Record<string, unknown>).title = token('app.name');
    });
    files['src/pages.json'] = structuredConfig(base['src/pages.json']!, value => {
      // 自绘导航与页面共享语言、主题和购物车数量，基础模板的原生 tabBar 保持独立。
      Object.assign(value.globalStyle as object, { navigationBarTitleText: token('app.name'), navigationStyle: 'custom' });
      const pages = value.pages as { path: string }[];
      value.pages = [...pages.map(({ path }) => ({ path })), { path: 'pages/cart/index' }];
      delete value.tabBar;
    });
  }
  if (options.sampleId === 'desktop-utility') {
    files['src-tauri/tauri.conf.json'] = structuredConfig(base['src-tauri/tauri.conf.json']!, value => {
      value.productName = token('app.name'); value.identifier = token('desktop.identifier');
      (value.app as { windows: { title: string }[] }).windows[0]!.title = token('app.name');
    });
  }
  return files;
}
