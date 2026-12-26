import { computed, reactive, readonly } from 'vue';
import {
  THEME_DEFAULTS, applyThemeToDocument, persistTheme, prefersDarkScheme, readStoredTheme,
  type ThemeState,
} from './theme';

const theme = reactive<ThemeState>(readStoredTheme());
let mediaBound = false;

function syncDocument(): void {
  applyThemeToDocument(theme, prefersDarkScheme());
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
    persistTheme({ ...theme });
    syncDocument();
  }

  return {
    theme: readonly(theme),
    scheme,
    patch,
    reset,
  };
}
