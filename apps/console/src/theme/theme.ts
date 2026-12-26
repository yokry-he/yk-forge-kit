export const THEME_STORAGE_KEY = 'yk-forgekit-console-theme-v1';

export const THEME_DEFAULTS = {
  mode: 'light',
  palette: 'obsidian-violet',
  layout: 'sidebar',
  width: 'centered',
  radius: 'balanced',
  density: 'default',
  surface: 'elevated',
  motion: 'spring',
  fontScale: 'md',
  lang: 'zh-CN',
} as const;

export type ThemeMode = 'light' | 'dark' | 'system';
export type ThemePalette =
  | 'obsidian-violet' | 'sky-mint' | 'morning-azure' | 'sakura-mist' | 'oat-paper'
  | 'lilac-cloud' | 'matcha-sage' | 'peach-apricot' | 'glacier-silver' | 'indigo-breeze';
export type ThemeLayout = 'sidebar' | 'topnav' | 'rail';
export type ThemeWidth = 'centered' | 'fluid';
export type ThemeRadius = 'sharp' | 'balanced' | 'soft';
export type ThemeDensity = 'compact' | 'default' | 'comfortable';
export type ThemeSurface = 'flat' | 'elevated' | 'glass';
export type ThemeMotion = 'spring' | 'subtle' | 'reduced';
export type ThemeFontScale = 'sm' | 'md' | 'lg';
export type ThemeLang = 'zh-CN' | 'en' | 'ja';

export interface ThemeState {
  mode: ThemeMode;
  palette: ThemePalette;
  layout: ThemeLayout;
  width: ThemeWidth;
  radius: ThemeRadius;
  density: ThemeDensity;
  surface: ThemeSurface;
  motion: ThemeMotion;
  fontScale: ThemeFontScale;
  lang: ThemeLang;
}

export const THEME_ALLOWED: { [K in keyof ThemeState]: readonly ThemeState[K][] } = {
  mode: ['light', 'dark', 'system'],
  palette: ['obsidian-violet', 'sky-mint', 'morning-azure', 'sakura-mist', 'oat-paper', 'lilac-cloud', 'matcha-sage', 'peach-apricot', 'glacier-silver', 'indigo-breeze'],
  layout: ['sidebar', 'topnav', 'rail'],
  width: ['centered', 'fluid'],
  radius: ['sharp', 'balanced', 'soft'],
  density: ['compact', 'default', 'comfortable'],
  surface: ['flat', 'elevated', 'glass'],
  motion: ['spring', 'subtle', 'reduced'],
  fontScale: ['sm', 'md', 'lg'],
  lang: ['zh-CN', 'en', 'ja'],
};

export const PALETTE_SWATCHES: Record<ThemePalette, { primary: string; accent: string }> = {
  'obsidian-violet': { primary: '#6941FF', accent: '#22D3EE' },
  'sky-mint': { primary: '#0D9488', accent: '#38BDF8' },
  'morning-azure': { primary: '#2563EB', accent: '#60A5FA' },
  'sakura-mist': { primary: '#E11D74', accent: '#F472B6' },
  'oat-paper': { primary: '#B45309', accent: '#F59E0B' },
  'lilac-cloud': { primary: '#8B5CF6', accent: '#C084FC' },
  'matcha-sage': { primary: '#16A34A', accent: '#4ADE80' },
  'peach-apricot': { primary: '#EA580C', accent: '#FB923C' },
  'glacier-silver': { primary: '#475569', accent: '#94A3B8' },
  'indigo-breeze': { primary: '#4F46E5', accent: '#818CF8' },
};

const ATTR: Record<keyof ThemeState, string> = {
  mode: 'mode', palette: 'palette', layout: 'layout', width: 'width', radius: 'radius',
  density: 'density', surface: 'surface', motion: 'motion', fontScale: 'font-scale', lang: 'lang',
};

function isAllowed<K extends keyof ThemeState>(key: K, value: unknown): value is ThemeState[K] {
  return typeof value === 'string' && (THEME_ALLOWED[key] as readonly string[]).includes(value);
}

function normalizeStored(raw: unknown): Partial<ThemeState> {
  if (!raw || typeof raw !== 'object') return {};
  const source = raw as Record<string, unknown>;
  const next: Partial<ThemeState> = {};
  (Object.keys(THEME_DEFAULTS) as (keyof ThemeState)[]).forEach((key) => {
    let value = source[key];
    if (key === 'radius' && value === 'default') value = 'balanced';
    if (key === 'density' && value === 'spacious') value = 'comfortable';
    if (isAllowed(key, value)) Object.assign(next, { [key]: value });
  });
  return next;
}

export function readStoredTheme(): ThemeState {
  const state: ThemeState = { ...THEME_DEFAULTS };
  try {
    Object.assign(state, normalizeStored(JSON.parse(localStorage.getItem(THEME_STORAGE_KEY) || 'null')));
  } catch { /* Ignore unreadable storage and keep defaults. */ }
  return state;
}

export function resolvedScheme(mode: ThemeMode, prefersDark = false): 'light' | 'dark' {
  if (mode === 'system') return prefersDark ? 'dark' : 'light';
  return mode;
}

export function applyThemeToDocument(theme: ThemeState, prefersDark = false): void {
  const root = document.documentElement;
  (Object.keys(ATTR) as (keyof ThemeState)[]).forEach((key) => {
    root.setAttribute(`data-${ATTR[key]}`, theme[key]);
  });
  const scheme = resolvedScheme(theme.mode, prefersDark);
  root.setAttribute('data-scheme', scheme);
  root.classList.toggle('dark', scheme === 'dark');
  root.lang = theme.lang;
  root.style.colorScheme = scheme;
}

export function persistTheme(theme: ThemeState): void {
  try { localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(theme)); }
  catch { /* Persistence is best-effort in private browsing. */ }
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function prefersDarkScheme(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}
