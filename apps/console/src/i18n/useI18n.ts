import { computed } from 'vue';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import en from 'element-plus/es/locale/lang/en';
import ja from 'element-plus/es/locale/lang/ja';
import { useTheme } from '../theme/useTheme';
import { messages, type Locale } from './messages';

const elementLocales = { 'zh-CN': zhCn, en, ja } as const;

export function isLocale(value: string): value is Locale {
  return value === 'zh-CN' || value === 'en' || value === 'ja';
}

export function translate(locale: Locale, key: string, vars?: Record<string, string | number>): string {
  const table = messages[locale] ?? messages['zh-CN'];
  let text = table[key] ?? messages['zh-CN'][key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

export function useI18n() {
  const { theme, patch } = useTheme();
  const locale = computed(() => theme.lang);
  const elementLocale = computed(() => elementLocales[theme.lang]);

  function t(key: string, vars?: Record<string, string | number>): string {
    return translate(theme.lang, key, vars);
  }

  function setLocale(next: Locale): void {
    patch({ lang: next });
  }

  return { locale, elementLocale, t, setLocale };
}
