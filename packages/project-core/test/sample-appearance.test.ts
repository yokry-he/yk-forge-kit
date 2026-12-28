import { runInNewContext } from 'node:vm';
import { ModuleKind, ScriptTarget, transpileModule } from 'typescript';
import { describe, expect, it } from 'vitest';
import { renderProjectFiles } from '../src/index.js';

const desktop = renderProjectFiles({ name: 'writing', template: 'tauri-desktop', sampleId: 'desktop-utility', features: [] });

// 只执行内嵌样板的纯逻辑和偏好恢复，不启动浏览器或原生窗口。
function evaluate(file: string, context: Record<string, unknown> = {}) {
  const exports = {};
  const { outputText } = transpileModule(desktop[file]!, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, { exports, ...context });
  return exports;
}

describe('样板外观与本地数据边界', () => {
  it('按码点计数，保留空行，空白分词不产生空词', () => {
    const { statistics } = evaluate('src/statistics.ts') as { statistics: (value: string) => Record<string, number> };
    expect(statistics('')).toMatchObject({ characters: 0, words: 0, minutes: 0, lines: 0 });
    expect(statistics('中文 abc 12\n🌷')).toEqual({
      characters: 11, han: 2, letters: 3, digits: 2, spaces: 3, other: 1, words: 4, lines: 2, minutes: 1,
    });
    expect(statistics(' \r\n\n')).toMatchObject({ words: 0, minutes: 0, lines: 3 });
  });

  it('桌面恢复偏好时仅接受已知选项及本地图片，坏数据不阻止启动', () => {
    function restore(data: string) {
      const runtime = evaluate('src/composables/useAppearance.ts', {
        URL,
        localStorage: { getItem: () => data },
        require: (id: string) => {
          if (id === 'vue') return { ref: (value: unknown) => ({ value }), computed: (get: () => unknown) => ({ get value() { return get(); } }) };
          if (id === '@tauri-apps/api/core') return { isTauri: () => true };
          return { default: { theme: 'dark' } };
        },
      }) as { useAppearance: () => { state: { value: Record<string, unknown> }; storageFailed: { value: boolean } } };
      return runtime.useAppearance();
    }
    expect(restore('{').storageFailed.value).toBe(true);
    expect(restore('{}').state.value.mode).toBe('dark');
    const { state } = restore(JSON.stringify({
      mode: 'light', lang: 'en', radius: 'obsolete', wallpaperBlur: 150,
      wallpaperCustom: 'https://example.org/remote.jpg', text: 'private',
    }));
    expect(state.value).toMatchObject({ mode: 'light', lang: 'en', radius: 'balanced', wallpaperBlur: 24, wallpaperCustom: '' });
    expect(state.value).not.toHaveProperty('text');
  });

  it('商城五个入口均有源页面，保留基础模板独立的原生导航', () => {
    const base = { name: 'store', template: 'uniapp' as const, features: [] };
    const store = renderProjectFiles({ ...base, sampleId: 'mini-program-storefront' });
    const pages = JSON.parse(store['src/pages.json']!);
    expect(pages.globalStyle.navigationStyle).toBe('custom');
    expect(pages.tabBar).toBeUndefined();
    expect(pages.pages.map((page: { path: string }) => page.path).sort()).toEqual(
      ['cart', 'detail', 'index', 'list', 'profile'].map(name => 'pages/' + name + '/index'));
    for (const { path } of pages.pages) expect(store['src/' + path + '.vue']).toBeTruthy();
    expect(JSON.parse(renderProjectFiles(base)['src/pages.json']!).tabBar.list).toHaveLength(3);
  });
});
