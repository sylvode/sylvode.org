import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { locales, localeTags } from './src/i18n/locales.ts';
import { showFamilyMap } from './src/config/projects.ts';

// Optional home page sections behind a build-time switch: when a switch is
// off, the section's import resolves to an empty component, so nothing of it
// (markup, styles, scripts) reaches the module graph or dist/.
const section = (on, file) => fileURLToPath(new URL(`./src/components/${on ? file : 'SectionOff.astro'}`, import.meta.url));

export default defineConfig({
  site: 'https://sylvode.org',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    inlineStylesheets: 'never'
  },
  integrations: [
    {
      // three.js ships only with the family map, and its licence text with it.
      name: 'family-map-licence',
      hooks: {
        'astro:build:done': ({ dir }) => {
          if (!showFamilyMap) rmSync(new URL('licenses/MIT-three.js.txt', dir), { force: true });
        }
      }
    },
    sitemap({
      i18n: {
        defaultLocale: 'en',
        locales: Object.fromEntries(locales.map((l) => [l, localeTags[l].lang]))
      }
    })
  ],
  vite: {
    resolve: {
      alias: {
        '@home/family-map': section(showFamilyMap, 'HomeFamilyMap.astro')
      }
    },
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
