/**
 * Lightweight, zero-dependency internationalization for the renderer UI.
 * Supports English (`en`) and Italian (`it`), persisted in localStorage.
 */
import { create } from 'zustand';
import { EN } from './i18n-en';
import { IT } from './i18n-it';

export type Locale = 'en' | 'it';
export type TranslationKey = keyof typeof EN;

const DICTS: Record<Locale, Record<TranslationKey, string>> = { en: EN, it: IT };
const STORAGE_KEY = 'meshwork:locale';

export const LOCALES: { id: Locale; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'it', label: 'Italiano' },
];

function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'it') return saved;
  } catch {
    // Ignore storage errors in restricted environments.
  }
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('it') ? 'it' : 'en';
}

interface I18nState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

export const useI18nStore = create<I18nState>((set) => ({
  locale: initialLocale(),
  setLocale: (locale) => {
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Ignore storage errors.
    }
    if (typeof document !== 'undefined') document.documentElement.lang = locale;
    set({ locale });
  },
}));

/** Interpolates `{var}` placeholders inside a translated string. */
function format(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_m, k: string) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
}

/** Reads a translation using the active locale outside React components. */
export function t(key: TranslationKey, vars?: Record<string, string | number>): string {
  const { locale } = useI18nStore.getState();
  return format(DICTS[locale][key] ?? EN[key] ?? key, vars);
}

/** React hook returning the current locale, setter, and reactive `t()` function. */
export function useI18n() {
  const locale = useI18nStore((s) => s.locale);
  const setLocale = useI18nStore((s) => s.setLocale);
  const tr = (key: TranslationKey, vars?: Record<string, string | number>) => format(DICTS[locale][key] ?? EN[key] ?? key, vars);
  return { locale, setLocale, t: tr };
}
