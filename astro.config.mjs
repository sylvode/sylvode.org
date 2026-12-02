import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { locales, localeTags } from './src/i18n/locales.ts';

export default defineConfig({
  site: 'https://sylvode.org',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    inlineStylesheets: 'never'
  },
  integrations: [
    sitemap({
      i18n: {
        defaultLocale: 'en',
        locales: Object.fromEntries(locales.map((l) => [l, localeTags[l].lang]))
      }
    })
  ],
  vite: {
    build: {
      // The CSP allows fonts only from 'self', so never inline assets as data: URIs.
      // This also keeps every script an external file (script-src 'self', no inline code).
      assetsInlineLimit: 0,
      // The family map's renderer (three.js, about 540 kB before gzip) is one
      // chunk loaded on demand by the home page only; see family-map/flow-boot.ts.
      chunkSizeWarningLimit: 600
    }
  },
  i18n: {
    defaultLocale: 'en',
    locales: [...locales],
    routing: {
      prefixDefaultLocale: false
    }
  }
});
