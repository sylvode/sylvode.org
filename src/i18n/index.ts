import type en from './en.json';
import { locales, defaultLocale, localeTags, type Locale } from './locales';

export { locales, defaultLocale, localeTags };
export type { Locale };
export type Dictionary = typeof en;

// Every src/i18n/<code>.json is loaded automatically. To add a locale, add the
// JSON file (same shape as en.json) and append its code in locales.ts.
const files = import.meta.glob<Dictionary>('./*.json', { eager: true, import: 'default' });

export function getDictionary(locale: Locale): Dictionary {
  const dict = files[`./${locale}.json`];
  if (!dict) throw new Error(`Missing dictionary for locale "${locale}"`);
  return dict;
}

export function localeName(locale: Locale): string {
  return getDictionary(locale).meta.localeName;
}

// Short visible label for the language switcher (e.g. "EN"); localeName is its accessible name.
export function localeLabel(locale: Locale): string {
  return getDictionary(locale).meta.localeLabel;
}

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

export function localePath(locale: Locale, path: string): string {
  const normalized = path === '' ? '/' : path.startsWith('/') ? path : `/${path}`;
  if (locale === defaultLocale) return normalized;
  return normalized === '/' ? `/${locale}/` : `/${locale}${normalized}`;
}

// Used by every page's getStaticPaths: en has no prefix, others use /<code>/.
export function localeStaticPaths() {
  return locales.map((l) => ({ params: { lang: l === defaultLocale ? undefined : l } }));
}

export function localeFromParam(lang: string | undefined): Locale {
  return lang && isLocale(lang) ? lang : defaultLocale;
}
