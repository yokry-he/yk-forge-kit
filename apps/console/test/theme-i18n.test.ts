// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { THEME_DEFAULTS, THEME_STORAGE_KEY, applyThemeToDocument, readStoredTheme } from '../src/theme/theme';
import { translate } from '../src/i18n/useI18n';
import { initTheme, useTheme } from '../src/theme/useTheme';

describe('console theme and i18n', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-mode');
    initTheme();
  });

  it('defaults to light Obsidian Violet and zh-CN', () => {
    const theme = readStoredTheme();
    expect(theme).toMatchObject(THEME_DEFAULTS);
    applyThemeToDocument(theme, false);
    expect(document.documentElement.getAttribute('data-mode')).toBe('light');
    expect(document.documentElement.getAttribute('data-palette')).toBe('obsidian-violet');
    expect(document.documentElement.getAttribute('data-visual-style')).toBe('vibrant');
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('persists appearance changes and keeps Chinese copy as the default locale', () => {
    const { patch, reset } = useTheme();
    patch({ mode: 'dark', palette: 'matcha-sage', layout: 'rail', lang: 'en', visualStyle: 'wallpaper', wallpaperMode: 'hero', wallpaperScrim: 42 });
    expect(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) || '{}')).toMatchObject({ mode: 'dark', palette: 'matcha-sage', lang: 'en', visualStyle: 'wallpaper', wallpaperMode: 'hero', wallpaperScrim: 42 });
    expect(document.documentElement.getAttribute('data-visual-style')).toBe('wallpaper');
    expect(document.documentElement.getAttribute('data-wallpaper-mode')).toBe('hero');
    expect(document.documentElement.getAttribute('data-scheme')).toBe('dark');
    expect(translate('zh-CN', 'projects.loading')).toBe('正在加载项目列表…');
    expect(translate('en', 'nav.projects')).toBe('Projects');
    expect(translate('ja', 'nav.assets')).toBe('アセット');
    reset();
    expect(readStoredTheme().palette).toBe('obsidian-violet');
  });
});
