# sylvode.org

Static community website for the open-source projects maintained by Sylvode LLC.
Astro 7, plain CSS, TypeScript. No server code, no analytics, no cookies, no
third-party requests (fonts are self-hosted).

The site has 16 pages: home, About, Projects, Privacy and Terms in English
(`/`), Chinese (`/zh/`) and Georgian (`/ka/`), plus a trilingual 404 page. It
also publishes `/.well-known/security.txt` and a sitemap.

The family map section of the home page is off by default: `showFamilyMap`
in `src/config/projects.ts` is a build-time switch. Off, the site ships no
JavaScript. On, the home pages show the animated family map: one same-origin
module script and the three.js chunk it loads (without JavaScript, WebGL 2 or
with reduced motion, the map stays a static drawing).
`showHomeProducts` in the same file switches the product groups on the home
page, also off by default: the hero's projects panel links each project to its
panel on the Projects page, which always lists every project.

## Requirements

Node.js 22.18 or newer (the build gate and the tests load TypeScript modules
through Node's type stripping).

## Build, test and preview

```sh
npm ci
npm run build      # astro check, astro build, then scripts/check-dist.mjs
npm test           # unit tests; with dist/ present, also the build-gate cases
npm run preview    # serves dist/ locally (Astro preview server)
npx wrangler dev   # serves dist/ with public/_headers and public/_redirects applied
npm run dev        # development server
```

`npm run build` writes the site to `dist/` and then runs the build gate,
`scripts/check-dist.mjs`, which parses every shipped markup file
(`scripts/html-tokens.mjs`) and fails the build on, among others:

- with the family map off, any script, JavaScript file or `data-map`; with it
  on, any script other than the map's entry module on the home pages and the
  scene chunk it imports; inline scripts, event handler attributes,
  `javascript:` URLs, `srcdoc`, frames, objects and `<base>`;
- resources from other hosts or `data:` URLs in HTML and CSS, and `@import`;
- with the family map on, client data outside its contract: the home figure's
  `data-map` attribute must hold exactly the catalogue's products, groups and
  public relations (`src/config/projects.ts`) with allowlisted keys, and no
  shipped script may carry relation data of its own;
- inline styles, forbidden marketing wording, placeholder text, broken
  internal links, links to the removed Contact page, files of a type that is
  not expected to ship;
- the legal name outside the About company panel, Privacy and Terms, or an
  About page whose panel does not visibly show the legal name, country and
  city;
- a hero projects panel on a home page that does not link every project to
  its panel on the Projects page, or product cards on a home page that do not
  follow `showHomeProducts`;
- JavaScript or CSS over its size budget.

`tests/gate/gate-cases.test.ts` runs the gate against mutated copies of
`dist/` to show each rule failing; run `npm test` after `npm run build`. The
cases about the map's script and data run against a build with the map on and
are skipped otherwise.

## Entity slots

All legal-entity facts live in `src/config/entity.ts`. The optional slots
(`legalAddress`, `registrationId`, `phone`, `governingLaw`) are `null`; an
empty slot renders nothing anywhere on the site. A filled slot appears in the
About company panel, Privacy or Terms as applicable, and in the JSON-LD
`Organization` object. `email` and `securityEmail` must be `@sylvode.org`
addresses; `securityEmail` is the contact in `/.well-known/security.txt`,
whose `Expires` is build time plus 180 days.

```sh
npm run check:entity               # list empty slots, validate formats
npm run check:entity -- --strict   # also fail unless the required slots are set
```

## Projects

The catalogue is `src/config/projects.ts`; descriptions are in
`src/i18n/en.json`, `src/i18n/zh.json` and `src/i18n/ka.json` under
`projects.items`. To add a
project, append one entry and one description per locale. Descriptions must
stay within what the project's README states. Relations between projects in
the catalogue are public and drawn on the family map.

## Adding a locale

1. Copy `src/i18n/en.json` to `src/i18n/<code>.json` and translate it
   (`meta.localeLabel` is the language's label in the switcher,
   `meta.localeName` its full name).
2. Append `<code>` to `src/i18n/locales.ts` with its `lang` and Open Graph tags.
3. If the script is not covered by the self-hosted fonts, add a face for it
   with a `unicode-range` (see the Georgian face in `src/styles/global.css`).

Pages live once under `src/pages/[...lang]/` and are generated for every
enabled locale. The language switcher appears when more than one locale is
enabled: one link per other locale, the current one marked, no script.

## Brand assets

The mark is two growth rings around a small tree. `src/components/Mark.astro`
inlines the full mark (64-unit grid, 24 px and up; ink via `currentColor`, tree
via `--sv-accent`) in the header and footer. The artwork lives in two sources,
`scripts/brand/mark.svg` and `scripts/brand/mark-small.svg` (16-unit small cut
for sizes below 24 px); `tests/brand/mark.test.ts` checks that `Mark.astro`
matches `mark.svg`.
`public/favicon.svg` follows the browser theme with a `<style>` element, which
is why `public/_headers` gives that one path its own narrow CSP. The site green
is `#1f6b45` (light) and `#6fbf8e` (dark) in every asset.

The raster files (`favicon-16.png`, `favicon-32.png`, `favicon.ico`,
`apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `og.png`) are generated
by `python3 scripts/make-brand-assets.py` with a headless Chrome or Chromium
binary (set `CHROME` to its path) and no Python packages. The script also
rewrites `public/favicon.svg` and `scripts/brand/lockup.svg` (the lockup used
for `og.png`; it keeps the outlined wordmark paths already in that file). The
favicons come from the small cut, everything else from the full mark.
`--export DIR` also writes the set for use outside the site: marks (full, mono,
small cut), lockups and avatars in light and dark, `favicon.svg`, plus two
512 px avatar PNGs (not shipped in `dist`). Run it after changing a source mark
and commit the results.

## Deployment

The site is deployed as Cloudflare Workers static assets: `wrangler.toml`
serves `dist/` with `public/_headers` (security headers, CSP, caching) and
`public/_redirects`. A minimal Worker (`worker/index.js`) runs first on every
request: it answers `www.sylvode.org` and plain-http requests with a 301 to the
same path and query on `https://sylvode.org`, answers the exact legacy path
`/install.sh` with a 302 to the commit-pinned Tensvode installer script, and
passes everything else to the assets unchanged. The repository holds no account identifiers or
credentials; `npm run deploy:dry` and `npm run deploy` (`wrangler deploy`)
take them from the environment of whoever deploys (`wrangler login`, or
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`).

## Licenses

Site code: Apache-2.0 (`LICENSE`). Site content (the text under `src/i18n/`
and `public/og.png`): CC BY 4.0 (`LICENSE-CONTENT.md`). Project names and logos
are not covered by either license.

Third-party files shipped with the site, with their license texts served from
`public/licenses/`:

- Hanken Grotesk, JetBrains Mono and Noto Sans Georgian fonts: SIL Open Font
  License 1.1 (`OFL-HankenGrotesk.txt`, `OFL-JetBrainsMono.txt`,
  `OFL-NotoSansGeorgian.txt`); the subsets are made by `scripts/make-fonts.py`,
  and the Georgian face is fetched only by the Georgian pages and the 404 page;
- three.js r187, used by the animated family map: MIT (`MIT-three.js.txt`;
  shipped only when the family map is on).
