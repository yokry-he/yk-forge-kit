import { wallpaperDataUrl, type WallpaperId } from './wallpapers';

export const WALLPAPER_IMAGE_KEY = 'yk-forgekit-console-wallpaper-v1';

export interface ExtractedColors {
  primary: string;
  secondary: string;
  darkPrimary: string;
  darkSecondary: string;
}

export function readCustomWallpaper(): string {
  try { return localStorage.getItem(WALLPAPER_IMAGE_KEY) || ''; }
  catch { return ''; }
}

export function persistCustomWallpaper(dataUrl: string): void {
  try {
    if (dataUrl) localStorage.setItem(WALLPAPER_IMAGE_KEY, dataUrl);
    else localStorage.removeItem(WALLPAPER_IMAGE_KEY);
  } catch { /* Quota or private mode: keep the in-memory image for this session. */ }
}

export function activeWallpaperSrc(id: WallpaperId, custom: string): string {
  if (id === 'custom' && custom) return custom;
  return wallpaperDataUrl(id === 'custom' ? 'mist' : id);
}

export function resizeImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) { reject(new Error('not-image')); return; }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read-failed'));
    reader.onload = () => {
      void resizeImageSrc(String(reader.result)).then(resolve, reject);
    };
    reader.readAsDataURL(file);
  });
}

export function resizeImageSrc(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (/^https?:/i.test(src)) image.crossOrigin = 'anonymous';
    image.onload = () => {
      try {
        const max = 1600;
        const width = image.naturalWidth || 1600;
        const height = image.naturalHeight || 1000;
        const scale = Math.min(1, max / Math.max(width, height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('canvas')); return; }
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      } catch (error) { reject(error instanceof Error ? error : new Error('resize-failed')); }
    };
    image.onerror = () => reject(new Error('image-failed'));
    image.src = src;
  });
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  const hex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`.toUpperCase();
}

export function extractColorsFromImage(src: string): Promise<ExtractedColors> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (/^https?:/i.test(src)) image.crossOrigin = 'anonymous';
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 48; canvas.height = 32;
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('canvas')); return; }
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const buckets = new Map<number, { h: number; s: number; l: number; n: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const [h, s, l] = rgbToHsl(data[i]!, data[i + 1]!, data[i + 2]!);
          if (s < 0.18 || l < 0.12 || l > 0.9) continue;
          const key = Math.round(h / 18);
          const prev = buckets.get(key) ?? { h: 0, s: 0, l: 0, n: 0 };
          prev.h += h; prev.s += s; prev.l += l; prev.n += 1;
          buckets.set(key, prev);
        }
        const ranked = [...buckets.values()].sort((a, b) => b.n * b.s - a.n * a.s);
        const first = ranked[0] ?? { h: 250, s: 0.7, l: 0.5, n: 1 };
        const second = ranked.find((item) => Math.abs(item.h / item.n - first.h / first.n) > 28) ?? { h: (first.h / first.n + 48) % 360, s: 0.65, l: 0.52, n: 1 };
        const tone = (item: { h: number; s: number; l: number; n: number }, light: number) =>
          hslToHex(item.h / item.n, Math.min(0.78, Math.max(0.42, item.s / item.n)), light);
        resolve({
          primary: tone(first, 0.46),
          secondary: tone(second, 0.48),
          darkPrimary: tone(first, 0.68),
          darkSecondary: tone(second, 0.7),
        });
      } catch (error) { reject(error instanceof Error ? error : new Error('extract-failed')); }
    };
    image.onerror = () => reject(new Error('image-failed'));
    image.src = src;
  });
}
