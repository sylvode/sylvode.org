// Enabled locales. To add one, append its code here, add its tags below and add src/i18n/<code>.json.
export const locales = ['en', 'zh', 'ka'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'en';

// BCP 47 tag for <html lang>, hreflang and the sitemap; Open Graph locale for og:locale.
export const localeTags: Record<Locale, { lang: string; og: string }> = {
  en: { lang: 'en', og: 'en_US' },
  zh: { lang: 'zh-CN', og: 'zh_CN' },
  ka: { lang: 'ka', og: 'ka_GE' }
};
