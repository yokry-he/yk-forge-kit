import { computed, reactive, readonly } from 'vue';
import {
  THEME_DEFAULTS, applyThemeToDocument, persistTheme, prefersDarkScheme, readStoredTheme,
  type ThemeState,
} from './theme';
import { activeWallpaperSrc, persistCustomWallpaper, readCustomWallpaper } from './wallpaper';
import { wallpaperCssUrl } from './wallpapers';

const theme = reactive<ThemeState>(readStoredTheme());
let mediaBound = false;

function syncDocument(): void {
  applyThemeToDocument(theme, prefersDarkScheme());
  const src = activeWallpaperSrc(theme.wallpaperId, readCustomWallpaper());
  document.documentElement.style.setProperty('--wall-image', wallpaperCssUrl(src));
}

function bindSystemScheme(): void {
  if (mediaBound || typeof matchMedia !== 'function') return;
  mediaBound = true;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (theme.mode === 'system') syncDocument();
  });
}

export function initTheme(): void {
  Object.assign(theme, readStoredTheme());
  syncDocument();
  bindSystemScheme();
}

export function useTheme() {
  const scheme = computed(() => theme.mode === 'system' ? (prefersDarkScheme() ? 'dark' : 'light') : theme.mode);

  function patch(partial: Partial<ThemeState>): void {
    Object.assign(theme, partial);
    persistTheme({ ...theme });
    syncDocument();
  }

  function reset(): void {
    Object.assign(theme, THEME_DEFAULTS);
    persistCustomWallpaper('');
    persistTheme({ ...theme });
    syncDocument();
  }

  function setCustomWallpaper(dataUrl: string): void {
    persistCustomWallpaper(dataUrl);
    Object.assign(theme, {
      wallpaperId: dataUrl ? 'custom' : 'mist',
      extractedPrimary: '', extractedSecondary: '', extractedDarkPrimary: '', extractedDarkSecondary: '',
    });
    persistTheme({ ...theme });
    syncDocument();
  }

  return {
    theme: readonly(theme),
    scheme,
    patch,
    reset,
    setCustomWallpaper,
    customWallpaper: () => readCustomWallpaper(),
  };
}
