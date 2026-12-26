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
  visualStyle: 'vibrant',
  wallpaperMode: 'full',
  wallpaperId: 'mist',
  wallpaperBlurFull: 6,
  wallpaperBlurHero: 0,
  wallpaperScrim: 35,
  wallpaperGlass: 78,
  extractedPrimary: '',
  extractedSecondary: '',
  extractedDarkPrimary: '',
  extractedDarkSecondary: '',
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
export type ThemeVisualStyle = 'minimal' | 'vibrant' | 'wallpaper';
export type ThemeWallpaperMode = 'full' | 'hero';
export type ThemeWallpaperId = 'mist' | 'prism' | 'warm' | 'deep' | 'custom';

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
  visualStyle: ThemeVisualStyle;
  wallpaperMode: ThemeWallpaperMode;
  wallpaperId: ThemeWallpaperId;
  wallpaperBlurFull: number;
  wallpaperBlurHero: number;
  wallpaperScrim: number;
  wallpaperGlass: number;
  extractedPrimary: string;
  extractedSecondary: string;
  extractedDarkPrimary: string;
  extractedDarkSecondary: string;
}

export const THEME_ALLOWED = {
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
  visualStyle: ['minimal', 'vibrant', 'wallpaper'],
  wallpaperMode: ['full', 'hero'],
  wallpaperId: ['mist', 'prism', 'warm', 'deep', 'custom'],
} as const;

export const PALETTE_SWATCHES: Record<ThemePalette, { primary: string; accent: string; secondary: string; darkPrimary: string; darkSecondary: string }> = {
  'obsidian-violet': { primary: '#6941FF', accent: '#06B6D4', secondary: '#06B6D4', darkPrimary: '#8B7CFF', darkSecondary: '#22D3EE' },
  'sky-mint': { primary: '#0D9488', accent: '#F59E0B', secondary: '#F59E0B', darkPrimary: '#2DD4BF', darkSecondary: '#FBBF24' },
  'morning-azure': { primary: '#2563EB', accent: '#10B981', secondary: '#10B981', darkPrimary: '#60A5FA', darkSecondary: '#34D399' },
  'sakura-mist': { primary: '#E11D74', accent: '#8B5CF6', secondary: '#8B5CF6', darkPrimary: '#F472B6', darkSecondary: '#A78BFA' },
  'oat-paper': { primary: '#C2410C', accent: '#0D9488', secondary: '#0D9488', darkPrimary: '#FB923C', darkSecondary: '#2DD4BF' },
  'lilac-cloud': { primary: '#8B5CF6', accent: '#F472B6', secondary: '#F472B6', darkPrimary: '#A78BFA', darkSecondary: '#F9A8D4' },
  'matcha-sage': { primary: '#16A34A', accent: '#D97706', secondary: '#D97706', darkPrimary: '#4ADE80', darkSecondary: '#FBBF24' },
  'peach-apricot': { primary: '#EA580C', accent: '#0EA5E9', secondary: '#0EA5E9', darkPrimary: '#FB923C', darkSecondary: '#38BDF8' },
  'glacier-silver': { primary: '#475569', accent: '#0EA5E9', secondary: '#0EA5E9', darkPrimary: '#CBD5E1', darkSecondary: '#7DD3FC' },
  'indigo-breeze': { primary: '#4F46E5', accent: '#06B6D4', secondary: '#06B6D4', darkPrimary: '#818CF8', darkSecondary: '#22D3EE' },
};

const ATTR = {
  mode: 'mode', palette: 'palette', layout: 'layout', width: 'width', radius: 'radius',
  density: 'density', surface: 'surface', motion: 'motion', fontScale: 'font-scale', lang: 'lang',
  visualStyle: 'visual-style', wallpaperMode: 'wallpaper-mode', wallpaperId: 'wallpaper',
} as const;

function isAllowed(key: keyof typeof THEME_ALLOWED, value: unknown): boolean {
  return typeof value === 'string' && (THEME_ALLOWED[key] as readonly string[]).includes(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

function hexOrEmpty(value: unknown): string {
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value) ? value.toUpperCase() : '';
}

function normalizeStored(raw: unknown): Partial<ThemeState> {
  if (!raw || typeof raw !== 'object') return {};
  const source = raw as Record<string, unknown>;
  const next: Partial<ThemeState> = {};
  (Object.keys(THEME_ALLOWED) as (keyof typeof THEME_ALLOWED)[]).forEach((key) => {
    let value = source[key];
    if (key === 'radius' && value === 'default') value = 'balanced';
    if (key === 'density' && value === 'spacious') value = 'comfortable';
    if (isAllowed(key, value)) Object.assign(next, { [key]: value });
  });
  next.wallpaperBlurFull = clampNumber(source.wallpaperBlurFull, 0, 24, THEME_DEFAULTS.wallpaperBlurFull);
  next.wallpaperBlurHero = clampNumber(source.wallpaperBlurHero, 0, 24, THEME_DEFAULTS.wallpaperBlurHero);
  next.wallpaperScrim = clampNumber(source.wallpaperScrim, 10, 85, THEME_DEFAULTS.wallpaperScrim);
  next.wallpaperGlass = clampNumber(source.wallpaperGlass, 50, 95, THEME_DEFAULTS.wallpaperGlass);
  next.extractedPrimary = hexOrEmpty(source.extractedPrimary);
  next.extractedSecondary = hexOrEmpty(source.extractedSecondary);
  next.extractedDarkPrimary = hexOrEmpty(source.extractedDarkPrimary);
  next.extractedDarkSecondary = hexOrEmpty(source.extractedDarkSecondary);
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
  (Object.keys(ATTR) as (keyof typeof ATTR)[]).forEach((key) => {
    root.setAttribute(`data-${ATTR[key]}`, String(theme[key]));
  });
  const scheme = resolvedScheme(theme.mode, prefersDark);
  root.setAttribute('data-scheme', scheme);
  root.classList.toggle('dark', scheme === 'dark');
  root.lang = theme.lang;
  root.style.colorScheme = scheme;
  const blur = theme.wallpaperMode === 'hero' ? theme.wallpaperBlurHero : theme.wallpaperBlurFull;
  root.style.setProperty('--wall-blur', `${blur}px`);
  root.style.setProperty('--wall-scrim', String(theme.wallpaperScrim / 100));
  root.style.setProperty('--wall-glass', String(theme.wallpaperGlass / 100));
  const extracted = scheme === 'dark' ? theme.extractedDarkPrimary : theme.extractedPrimary;
  const extractedSecondary = scheme === 'dark' ? theme.extractedDarkSecondary : theme.extractedSecondary;
  if (extracted && extractedSecondary) {
    root.style.setProperty('--primary', extracted);
    root.style.setProperty('--accent', extractedSecondary);
    root.style.setProperty('--secondary', extractedSecondary);
  } else {
    root.style.removeProperty('--primary');
    root.style.removeProperty('--accent');
    root.style.removeProperty('--secondary');
  }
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
