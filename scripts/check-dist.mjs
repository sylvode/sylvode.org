// Post-build assertions on dist/. Exits 1 on any failure.
// Usage: node scripts/check-dist.mjs [dir]   (default: dist/)
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { attr, classes, elements, normalizeText, parseTree, textOf } from './html-tokens.mjs';
// TypeScript modules, loaded through Node's type stripping: the gate checks the
// family map's data with the same parser the browser uses, against the
// catalogue it was built from.
import { parseMapData } from '../src/components/family-map/map-data.ts';
import { entity } from '../src/config/entity.ts';
import { groupOrder, projects, relations, showFamilyMap, showHomeProducts } from '../src/config/projects.ts';
import { INSTALL_SCRIPT_PATH, INSTALL_SCRIPT_URL } from '../worker/redirect.js';

const dist = process.argv[2] ? resolve(process.argv[2]) : new URL('../dist/', import.meta.url).pathname;
const SITE_HOST = 'sylvode.org';
const ALLOWED_RESOURCE_HOSTS = new Set([SITE_HOST, 'www.sylvode.org']);

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

if (!existsSync(dist)) {
  console.error('dist/ not found; run the build first');
  process.exit(1);
}

const files = walk(dist);
const problems = [];
let executableScripts = 0;
let thirdPartyHosts = 0;
let forbiddenWords = 0;
let brokenLinks = 0;

// File types: only these may ship. Markup types are parsed for scripts,
// handlers and URLs whatever their extension, because a browser renders them.
const SHIPPED_EXT = new Set(['.html', '.css', '.js', '.svg', '.png', '.ico', '.woff2', '.txt', '.xml', '.webmanifest']);
const SHIPPED_NAMES = new Set(['_headers', '_redirects']);
const MARKUP_EXT = new Set(['.html', '.htm', '.xhtml', '.shtml', '.svg', '.xml', '.xsl', '.xslt', '.rss', '.atom', '.mml']);
for (const f of files) {
  const rel = relative(dist, f);
  if (!SHIPPED_EXT.has(extname(f).toLowerCase()) && !SHIPPED_NAMES.has(rel)) problems.push(`${rel}: file type not allowed to ship`);
}

// Legacy /install.sh compatibility redirect lives strictly in worker/redirect.js
// (never as a shipped .sh asset and never as a wildcard or branch rule in _redirects).
const PINNED_INSTALL_URL = /^https:\/\/raw\.githubusercontent\.com\/sylvode\/tensvode\/[0-9a-f]{40}\/scripts\/install\.sh$/;
if (INSTALL_SCRIPT_PATH !== '/install.sh' || !PINNED_INSTALL_URL.test(INSTALL_SCRIPT_URL)) {
  problems.push('worker/redirect.js: /install.sh must pin an immutable 40-hex commit raw script URL');
}
const redirectsFile = join(dist, '_redirects');
if (existsSync(redirectsFile)) {
  for (const line of readFileSync(redirectsFile, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (/\.sh(?:[/?#\s]|$)/i.test(trimmed)) problems.push(`_redirects: shell-script redirect rule not allowed (${trimmed})`);
  }
}
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const markupFiles = files.filter((f) => MARKUP_EXT.has(extname(f).toLowerCase()));

// Home pages: /index.html (default locale) and /<code>/index.html for every
// other locale enabled in src/i18n/locales.ts; exactly these may carry the
// family map's module script. The family map is a build-time switch
// (`showFamilyMap`, src/config/projects.ts): with it off, the site ships no
// JavaScript at all, no `data-map` and no three.js licence text.
const localeSrc = readFileSync(new URL('../src/i18n/locales.ts', import.meta.url), 'utf8');
const LOCALES = [...(localeSrc.match(/export const locales = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
const DEFAULT_LOCALE = localeSrc.match(/defaultLocale: Locale = '([a-z-]+)'/)?.[1];
if (!LOCALES.length || !DEFAULT_LOCALE) problems.push('cannot read the locales from src/i18n/locales.ts');
const HOME_PAGES = new Set(LOCALES.map((l) => (l === DEFAULT_LOCALE ? 'index.html' : `${l}/index.html`)));
// About pages, one per locale, with that locale's dictionary: the company
// panel there is where the legal entity is identified on the site.
const ABOUT_PAGES = new Map(
  LOCALES.map((l) => [
    l === DEFAULT_LOCALE ? 'about/index.html' : `${l}/about/index.html`,
    JSON.parse(readFileSync(new URL(`../src/i18n/${l}.json`, import.meta.url), 'utf8'))
  ])
);
for (const a of ABOUT_PAGES.keys()) if (!existsSync(join(dist, a))) problems.push(`about page ${a} missing`);
for (const h of HOME_PAGES) if (!existsSync(join(dist, h))) problems.push(`home page ${h} missing`);
// Pages: the same five per locale, plus the one 404 page shared by all.
const PAGE_PATHS = ['', 'projects/', 'about/', 'privacy/', 'terms/'];
const WANT_PAGES = new Set(['404.html', ...LOCALES.flatMap((l) => PAGE_PATHS.map((p) => `${l === DEFAULT_LOCALE ? '' : `${l}/`}${p}index.html`))]);
const gotPages = new Set(htmlFiles.map((f) => relative(dist, f)));
for (const p of WANT_PAGES) if (!gotPages.has(p)) problems.push(`page ${p} missing`);
for (const p of gotPages) if (!WANT_PAGES.has(p)) problems.push(`${p}: page not in the expected set (${PAGE_PATHS.length} per locale plus 404.html)`);
const CONTACT_LINK = new RegExp(`^(?:https://sylvode\\.org)?(?:/(?:${LOCALES.join('|')}))?/contact/?(?:[#?].*)?$`, 'i');
const HASHED_SCRIPT = /^\/_astro\/[\w.-]+\.[\w-]{8}\.js$/;
const scriptEntries = new Set();
// The only JavaScript the site may ship, by role: the family map's entry (the
// home pages' one module script) and the scene chunk it imports (three.js).
// Any other file, or a second file in a role, fails: a new dependency or a
// split chunk is a reviewed change to this list, not a silent addition.
const SCRIPT_ROLES = showFamilyMap
  ? [
      { role: 'family map entry', re: /^\/_astro\/FamilyMap\.astro_astro_type_script_index_0_lang\.[\w-]{8}\.js$/, entry: true },
      { role: 'family map scene', re: /^\/_astro\/flow-scene\.[\w-]{8}\.js$/, entry: false }
    ]
  : [];
const MAP_OFF = 'the family map is off (showFamilyMap in src/config/projects.ts)';
// Total JavaScript, gzip level 9. three.js is most of it; about 5% headroom.
const JS_GZIP_BUDGET = 145_000;

// The client data contract. The browser receives the family map's data only
// through the home figure's `data-map` attribute: exactly these keys, the
// catalogue's products as {id, group}, its group order, and exactly the public
// relations declared in src/config/projects.ts as {from, to, both, textKey}.
// Shipped scripts carry no relation data of their own and no `note` key or
// false `public` flag, whatever the quoting.
const MAP_KEYS = new Set(['groups', 'products', 'relations', 'steps', 'id', 'group', 'from', 'to', 'both', 'textKey', 'emphasis', 'flows']);
const WANT_GROUPS = [...groupOrder];
const WANT_PRODUCTS = projects.map((p) => ({ id: p.id, group: p.group }));
const WANT_RELATIONS = relations.map((r) => ({ from: r.from, to: r.to, both: r.both, textKey: r.textKey ?? '' }));
if (!relations.length || relations.some((r) => r.public !== true || !r.textKey || 'note' in r)) {
  problems.push('src/config/projects.ts: every relation must be public, with a textKey and without a note');
}
const Q = '\\\\?["\'`]?';
const NOTE_KEY = new RegExp(`${Q}\\bnote${Q}\\s*:`);
const PUBLIC_FLAG = new RegExp(`${Q}\\bpublic${Q}\\s*:\\s*(?!!0\\b|true\\b)`);
const RELATION_LITERAL = new RegExp(`${Q}\\b(?:from|to)${Q}\\s*:\\s*\\\\?["'\`]`);
const SECRET_PATTERNS = [NOTE_KEY, PUBLIC_FLAG, RELATION_LITERAL];
// String escapes decoded before those rules, so "no\x74e" is still a note key.
const jsUnescape = (s) =>
  s.replace(/\\(?:x([0-9a-f]{2})|u\{([0-9a-f]{1,6})\}|u([0-9a-f]{4}))/gi, (m, x, b, u) => {
    const c = parseInt(x ?? b ?? u, 16);
    return c > 0x10ffff ? m : String.fromCodePoint(c);
  });
const keysOf = (v, out = new Set()) => {
  if (Array.isArray(v)) v.forEach((x) => keysOf(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.add(k); keysOf(x, out); }
  return out;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function checkMapData(rel, json) {
  if (/\bnote\b|\bpublic\b/i.test(json)) problems.push(`${rel}: data-map contains "note" or "public"`);
  let d;
  try {
    d = parseMapData(json);
  } catch (e) {
    problems.push(`${rel}: data-map rejected (${e.message})`);
    return;
  }
  const extra = [...keysOf(JSON.parse(json))].filter((k) => !MAP_KEYS.has(k));
  if (extra.length) problems.push(`${rel}: data-map keys outside the allowlist: ${extra.join(', ')}`);
  if (!same(d.groups, WANT_GROUPS)) problems.push(`${rel}: data-map groups differ from the catalogue`);
  if (!same(d.products, WANT_PRODUCTS)) problems.push(`${rel}: data-map products differ from the catalogue`);
  if (!same(d.relations, WANT_RELATIONS)) problems.push(`${rel}: data-map relations differ from the public relations in src/config/projects.ts`);
  const ids = new Set(WANT_PRODUCTS.map((p) => p.id));
  if (d.steps.some((s) => s.emphasis.some((e) => !ids.has(e)))) problems.push(`${rel}: data-map step emphasis names an unknown product`);
}

const forbidden = [
  /\bpricing\b/i, /\b(?:pricing|price|paid|premium|subscription) plans?\b/i, /\bplans? (?:start|from|per)\b/i, /\btrials?\b/i, /\bsubscri(?:be|ption)s?\b/i,
  /\bbuy\b/i, /\bpurchase\b/i, /\$/, /\bper month\b/i, /fluxpeer\.com/i, /openprx/i, /\bprx-(?:waf|sd)\b/i,
  // Georgian: price, paid, buy/buying, purchase, subscription, trial, per month.
  /ფას(?:ი|ებ|იან)/, /იყიდ|ყიდვ/, /შეძენ|შეიძინ/, /გამოწერ/, /საცდელ/, /თვეში/
];
const placeholders = [/\bPENDING\b/, /\bTODO\b/, /\bTBD\b/, /\bFIXME\b/, /lorem/i];

const exists = (urlPath) => {
  const clean = decodeURIComponent(urlPath.split('#')[0].split('?')[0]);
  if (clean === '' || clean === '/') return existsSync(join(dist, 'index.html'));
  const rel = clean.replace(/^\//, '');
  const candidates = [join(dist, rel), join(dist, rel, 'index.html')];
  return candidates.some((c) => existsSync(c) && statSync(c).isFile());
};

// CSS: escapes decoded and comments dropped before any URL rule.
const cssUnescape = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\(?:\r\n|[\n\f\r])/g, '')
    .replace(/\\([0-9a-f]{1,6})(?:\r\n|[\t\n\f\r ])?/gi, (_, h) => {
      const c = parseInt(h, 16);
      return c === 0 || c > 0x10ffff || (c >= 0xd800 && c <= 0xdfff) ? '�' : String.fromCodePoint(c);
    })
    .replace(/\\(.)/g, '$1');
function checkCss(where, css) {
  const code = cssUnescape(css);
  if (/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/i.test(code)) problems.push(`${where}: remote URL in CSS`);
  if (/@import\b/i.test(code)) problems.push(`${where}: @import in CSS`);
  if (/url\(\s*["']?\s*data:/i.test(code)) problems.push(`${where}: data: URL in CSS (CSP img-src 'self')`);
}

// Classes the shipped CSS hides content with (display none, visibility
// hidden, clipped to nothing, zero size or opacity): the company panel's legal
// name may not sit under any of them.
const HIDING_DECL = /display\s*:\s*none|visibility\s*:\s*hidden|clip-path\s*:\s*inset\(\s*50%|clip\s*:\s*rect|opacity\s*:\s*0(?![.\d])|font-size\s*:\s*0(?![.\d])|(?:width|height)\s*:\s*[01]px|transform\s*:\s*scale\(\s*0(?![.\d])/i;
const hidingClasses = new Set();
for (const f of files.filter((x) => x.endsWith('.css'))) {
  const css = cssUnescape(readFileSync(f, 'utf8'));
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (HIDING_DECL.test(m[2])) for (const c of m[1].matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) hidingClasses.add(c[1]);
  }
}
const isVisible = (el) => {
  for (let e = el; e && e.type === 'element'; e = e.parent) {
    if (e.attrs.some((a) => a.name === 'hidden' || a.name === 'inert')) return false;
    if ((attr(e, 'aria-hidden') ?? '').trim().toLowerCase() === 'true') return false;
    if (['head', 'script', 'style', 'template', 'noscript'].includes(e.name)) return false;
    if ((e.name === 'details' || e.name === 'dialog') && !e.attrs.some((a) => a.name === 'open')) return false;
    if (classes(e).some((c) => hidingClasses.has(c))) return false;
  }
  return true;
};

// Elements the site never uses and the CSP blocks; attributes whose value is a
// URL the browser fetches. Anchors and areas link out (`href` is a navigation,
// checked by the link rules), but their `ping` is a fetch.
const FORBIDDEN_ELEMENTS = new Set(['iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'portal', 'base']);
const RESOURCE_ATTRS = new Set(['src', 'href', 'xlink:href', 'data', 'poster', 'srcset', 'imagesrcset', 'ping', 'background', 'action', 'formaction', 'manifest', 'codebase', 'archive', 'longdesc', 'lowsrc', 'dynsrc', 'icon']);
const legalLower = entity.legalName.toLowerCase();
const visibleAttrs = (els) => els.flatMap((e) => e.attrs.filter((a) => ['title', 'alt', 'aria-label', 'placeholder', 'value'].includes(a.name)).map((a) => a.value));

for (const file of markupFiles) {
  const rel = relative(dist, file);
  const isHtml = file.endsWith('.html');
  const src = readFileSync(file, 'utf8');
  const tree = parseTree(src);
  const els = elements(tree);

  for (const name of tree.unterminated) problems.push(`${rel}: unterminated <${name}>`);
  for (const el of els) {
    if (el.duplicates.length) problems.push(`${rel}: <${el.name}> repeats attribute ${el.duplicates.join(', ')}`);
    if (FORBIDDEN_ELEMENTS.has(el.name)) problems.push(`${rel}: <${el.name}> element`);
    if (el.name === 'meta' && (attr(el, 'http-equiv') ?? '').trim().toLowerCase() === 'refresh') problems.push(`${rel}: meta refresh`);
    for (const a of el.attrs) {
      if (/^on/.test(a.name)) problems.push(`${rel}: inline event handler attribute ${a.name} on <${el.name}>`);
      if (a.name === 'srcdoc') problems.push(`${rel}: srcdoc on <${el.name}>`);
      // No script URL in any attribute, whatever the element.
      if (/(?:java|vb)script:/i.test(a.value.replace(/[\u0000- ]/g, ''))) problems.push(`${rel}: script URL in <${el.name} ${a.name}>`);
    }
    // Resource loads must be same-origin, and never data: (img-src 'self').
    const isLink = el.name === 'a' || el.name === 'area';
    const relAttr = (attr(el, 'rel') ?? '').toLowerCase().split(/\s+/);
    for (const a of el.attrs) {
      if (!RESOURCE_ATTRS.has(a.name)) continue;
      if (isLink && a.name === 'href') continue;
      if (el.name === 'link' && a.name === 'href' && (relAttr.includes('canonical') || relAttr.includes('alternate'))) continue;
      if (el.name === 'svg' || (el.name === 'use' && a.value.startsWith('#'))) continue;
      const value = a.value.trim();
      const urls = /srcset$/.test(a.name) ? value.split(',').map((c) => c.trim().split(/\s+/)[0]) : a.name === 'ping' ? value.split(/\s+/) : [value];
      for (const raw of urls.filter(Boolean)) {
        const u = raw.replace(/[\t\n\r]/g, '');
        if (/^data:/i.test(u)) problems.push(`${rel}: data: URL in <${el.name} ${a.name}> (CSP img-src 'self')`);
        if (!/^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(u)) continue;
        let host = '';
        try {
          host = new URL(u, 'https://x/').host;
        } catch {
          host = '(unparsable)';
        }
        if (!/^https?:|^[\\/]{2}/i.test(u) || !ALLOWED_RESOURCE_HOSTS.has(host)) {
          thirdPartyHosts++;
          problems.push(`${rel}: third-party resource <${el.name} ${a.name}="${u}">`);
        }
      }
    }
    if (el.name === 'style') checkCss(`${rel} <style>`, el.children.map((c) => c.raw ?? '').join(''));
  }

  // Scripts: none in any markup file except the HTML pages; there only
  // application/ld+json data blocks, and on the home pages exactly one
  // same-origin hashed module (the animated family map, CSP script-src 'self').
  const isHome = HOME_PAGES.has(rel);
  let modules = 0;
  for (const el of els.filter((e) => e.name === 'script')) {
    const type = (attr(el, 'type') ?? '').trim().toLowerCase();
    const s = attr(el, 'src');
    const body = el.children.map((c) => c.raw ?? '').join('');
    if (!isHtml) { problems.push(`${rel}: <script> in a non-HTML markup file`); continue; }
    if (type === 'application/ld+json') {
      if (s !== undefined) problems.push(`${rel}: data block with src`);
      if (NOTE_KEY.test(body)) problems.push(`${rel}: data block contains a note key`);
      continue;
    }
    executableScripts++;
    if (!showFamilyMap) problems.push(`${rel}: executable script while ${MAP_OFF}`);
    if (s === undefined) { problems.push(`${rel}: inline script`); continue; }
    if (body.trim()) problems.push(`${rel}: script with both src and inline code`);
    if (type !== 'module') problems.push(`${rel}: script ${s} is not type="module"`);
    if (!HASHED_SCRIPT.test(s)) { problems.push(`${rel}: script ${s} is not a same-origin hashed /_astro/ module`); continue; }
    if (!existsSync(join(dist, s))) problems.push(`${rel}: script ${s} missing from dist`);
    if (!isHome) problems.push(`${rel}: script ${s} on a page other than home`);
    modules++;
    scriptEntries.add(s);
  }
  if (!isHtml) continue;
  if (isHome && showFamilyMap && modules !== 1) problems.push(`${rel}: expected exactly 1 module script on the home page, found ${modules}`);

  // The family map's data (map-data.ts): exactly one data-map attribute on
  // each home page, on the map figure, nowhere else; whatever the quoting.
  const holders = els.flatMap((e) => e.attrs.filter((a) => a.name === 'data-map').map((a) => ({ el: e, a })));
  if (!isHome && holders.length) problems.push(`${rel}: data-map outside the home pages`);
  if (!showFamilyMap && holders.length) problems.push(`${rel}: data-map while ${MAP_OFF}`);
  if (isHome && showFamilyMap) {
    if (holders.length !== 1) problems.push(`${rel}: expected exactly 1 data-map, found ${holders.length}`);
    for (const { el } of holders) if (el.name !== 'figure' || !classes(el).includes('mapfig')) problems.push(`${rel}: data-map on <${el.name}> other than figure.mapfig`);
    if (els.filter((e) => e.name === 'figure' && classes(e).includes('mapfig')).length !== 1) problems.push(`${rel}: expected exactly 1 figure.mapfig`);
  }
  for (const { a } of holders) checkMapData(rel, a.value);

  // Home: the hero's projects panel links each project to its panel on the
  // Projects page; the product cards below it are a build-time switch
  // (`showHomeProducts`, src/config/projects.ts), one card per project when on.
  if (isHome) {
    const rows = els.filter((e) => e.name === 'a' && classes(e).includes('brow'));
    const want = projects.map((p) => p.id);
    const got = rows.map((e) => (attr(e, 'href') ?? '').split('#')[1] ?? '');
    if (!same(got, want)) problems.push(`${rel}: hero projects panel links ${got.join(', ')}, expected ${want.join(', ')}`);
    for (const e of rows) {
      const [path, id] = (attr(e, 'href') ?? '').split('#');
      const target = join(dist, path.replace(/^\//, ''), 'index.html');
      if (!existsSync(target) || !new RegExp(`\\sid=["']?${id}["'\\s>]`).test(readFileSync(target, 'utf8'))) problems.push(`${rel}: hero row link ${attr(e, 'href')} has no target`);
    }
    const cards = els.filter((e) => e.name === 'a' && classes(e).includes('pcard')).length;
    if (showHomeProducts && cards !== projects.length) problems.push(`${rel}: expected ${projects.length} product cards, found ${cards}`);
    if (!showHomeProducts && cards) problems.push(`${rel}: product cards while the home products are off (showHomeProducts in src/config/projects.ts)`);
  }

  if (els.some((e) => e.name === 'style' || e.attrs.some((a) => a.name === 'style'))) problems.push(`${rel}: inline style (blocked by CSP)`);

  // Visible text checks, on decoded, normalised text.
  const body = els.find((e) => e.name === 'body') ?? tree;
  const text = normalizeText(textOf(body));
  for (const re of forbidden) {
    if (re.test(text) || ((re.source.includes('fluxpeer') || re.source.includes('openprx') || re.source.includes('prx-')) && re.test(src))) {
      forbiddenWords++;
      problems.push(`${rel}: forbidden term ${re}`);
    }
  }
  for (const re of placeholders) {
    if (re.test(src)) problems.push(`${rel}: placeholder text ${re}`);
  }
  // Georgian is set in Mkhedruli: capitals (Mtavruli) are not used, and the
  // self-hosted Georgian face does not carry them.
  if (/[\u1c90-\u1cbf]/.test(text)) problems.push(`${rel}: Georgian capitals (Mtavruli) in visible text`);
  if (els.some((e) => e.name === 'dd' && !e.children.some((c) => c.type === 'element') && !normalizeText(textOf(e)))) problems.push(`${rel}: empty <dd>`);

  const title = els.find((e) => e.name === 'title');
  if (!title || !textOf(title).includes('Sylvode')) problems.push(`${rel}: <title> lacks "Sylvode"`);

  // The legal name is visible only as the value in the About page's company
  // panel and in the privacy and terms bodies (plus JSON-LD legalName, which
  // is not visible text). The footer carries no legal line. Text is compared
  // after entities are decoded, invisible characters dropped and whitespace
  // collapsed, so markup or spacing cannot split the name.
  const aboutDict = ABOUT_PAGES.get(rel);
  const panels = els.filter((e) => e.name === 'div' && classes(e).includes('entity'));
  if (!aboutDict && panels.length) problems.push(`${rel}: company panel outside the About pages`);
  const footers = els.filter((e) => e.name === 'footer');
  if (!footers.length) problems.push(`${rel}: no footer`);
  for (const f of footers) {
    const t = normalizeText([textOf(f), ...visibleAttrs(elements(f))].join(' ')).toLowerCase();
    if (t.includes(legalLower)) problems.push(`${rel}: "${entity.legalName}" in the footer`);
  }
  const isLegalPage = /(?:^|\/)(?:privacy|terms)\//.test(rel);
  if (!isLegalPage) {
    const skip = new Set(aboutDict ? panels.slice(0, 1) : []);
    const outside = elements({ children: body.children ?? [] }).filter((e) => ![...skip].some((p) => p === e || elements(p).includes(e)));
    const meta = els
      .filter((e) => e.name === 'meta' && /^(?:description|og:description|og:title|og:site_name|twitter:description|twitter:title)$/i.test(attr(e, 'name') ?? attr(e, 'property') ?? ''))
      .map((e) => attr(e, 'content') ?? '');
    const t = normalizeText([textOf(body, skip), title ? textOf(title) : '', ...meta, ...visibleAttrs(outside)].join(' ')).toLowerCase();
    if (t.includes(legalLower)) problems.push(`${rel}: "${entity.legalName}" in visible text outside the company panel, privacy and terms`);
  }

  // The About page must keep identifying the legal entity: its company panel
  // shows the legal name, the registration country and the city, visibly.
  if (aboutDict) {
    if (panels.length !== 1) problems.push(`${rel}: expected exactly 1 company panel, found ${panels.length}`);
    const panel = panels[0];
    const inPanel = panel ? elements(panel) : [];
    const legal = inPanel.filter((e) => (attr(e, 'itemprop') ?? '').split(/\s+/).includes('legalName'));
    const dds = inPanel.filter((e) => e.name === 'dd' && isVisible(e)).map((e) => normalizeText(textOf(e)));
    const v = aboutDict.entity?.values ?? {};
    if (!panel) problems.push(`${rel}: company panel missing`);
    if (legal.length !== 1 || normalizeText(textOf(legal[0])) !== entity.legalName || !isVisible(legal[0]) || !dds.includes(entity.legalName)) {
      problems.push(`${rel}: company panel lacks the visible legal name "${entity.legalName}"`);
    }
    for (const [what, value] of [['country', v.country], ['city', v.city]]) {
      if (!value || !dds.some((d) => d === value || d.startsWith(`${value} `))) problems.push(`${rel}: company panel lacks the registration ${what} "${value}"`);
    }
    // The Contact page is gone: each About page carries the security address
    // and the #security section.
    if (!src.includes(entity.securityEmail)) problems.push(`${rel}: About page lacks ${entity.securityEmail}`);
    if (!els.some((e) => e.name === 'section' && attr(e, 'id') === 'security')) problems.push(`${rel}: About page lacks a section with id="security"`);
  }

  // Links: none to the removed Contact page; internal links resolve.
  for (const el of els.filter((e) => e.name === 'a' || e.name === 'area')) {
    const href = attr(el, 'href');
    if (href === undefined) continue;
    if (CONTACT_LINK.test(href.trim())) problems.push(`${rel}: link to the removed Contact page`);
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) {
      if (href.startsWith(`https://${SITE_HOST}`)) {
        const path = href.slice(`https://${SITE_HOST}`.length) || '/';
        if (!exists(path)) { brokenLinks++; problems.push(`${rel}: broken link ${href}`); }
      }
      continue;
    }
    if (href.startsWith('#')) continue;
    if (!href.startsWith('/')) { brokenLinks++; problems.push(`${rel}: relative link ${href}`); continue; }
    if (!exists(href)) { brokenLinks++; problems.push(`${rel}: broken link ${href}`); }
  }
}

// Fonts, licences, CSS budget, remote URLs in CSS.
for (const f of ['fonts/hanken-grotesk-latin-wght.woff2', 'fonts/jetbrains-mono-latin-500.woff2', 'fonts/noto-sans-georgian-wght.woff2',
  'licenses/OFL-HankenGrotesk.txt', 'licenses/OFL-JetBrainsMono.txt', 'licenses/OFL-NotoSansGeorgian.txt', 'icons/arrow-up-right.svg', 'icons/arrow-right.svg',
  'favicon.svg', 'favicon.ico', 'favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'og.png', 'site.webmanifest']) {
  if (!existsSync(join(dist, f))) problems.push(`missing ${f}`);
}
// The three.js licence text ships exactly when three.js does.
const THREE_LICENCE = 'licenses/MIT-three.js.txt';
if (showFamilyMap && !existsSync(join(dist, THREE_LICENCE))) problems.push(`missing ${THREE_LICENCE}`);
if (!showFamilyMap && existsSync(join(dist, THREE_LICENCE))) problems.push(`${THREE_LICENCE} ships while ${MAP_OFF}`);
// The CSS budgets are a tripwire against unreviewed growth, not a target to
// trim to: raising them is a recorded decision, never a reason to drop focus,
// outline or reduced-motion rules.
// Raised for the third locale (Georgian face, its layout rules, the three-way
// switcher): about 5% above the size measured then (28,099 raw, 7,577 gzip).
const CSS_BUDGET = 29_504;
const CSS_GZIP_BUDGET = 7_960;
let cssBytes = 0;
let cssGzip = 0;
for (const f of files.filter((x) => x.endsWith('.css'))) {
  const buf = readFileSync(f);
  cssBytes += buf.length;
  cssGzip += gzipSync(buf, { level: 9 }).length;
  checkCss(relative(dist, f), buf.toString('utf8'));
}
if (cssBytes > CSS_BUDGET) problems.push(`CSS is ${cssBytes} bytes, budget ${CSS_BUDGET}`);
if (cssGzip > CSS_GZIP_BUDGET) problems.push(`CSS is ${cssGzip} bytes gzip, budget ${CSS_GZIP_BUDGET}`);
console.log(`check-dist: css ${cssBytes} bytes raw (budget ${CSS_BUDGET}), ${cssGzip} bytes gzip (budget ${CSS_GZIP_BUDGET})`);

// JavaScript: every shipped file is a hashed module under /_astro/, reachable
// from a home page entry, without eval or the Function constructor (the CSP
// has no 'unsafe-eval'); report raw and gzip sizes.
const jsFiles = files.filter((x) => /\.(?:js|mjs|cjs)$/.test(x));
let jsRaw = 0;
let jsGzip = 0;
for (const f of jsFiles) {
  const rel = '/' + relative(dist, f);
  const js = readFileSync(f);
  jsRaw += js.length;
  jsGzip += gzipSync(js, { level: 9 }).length;
  if (!HASHED_SCRIPT.test(rel)) problems.push(`${rel}: JavaScript outside /_astro/ or without a content hash`);
  const src = js.toString('utf8');
  if (/\beval\s*\(|\bnew\s+Function\s*\(|\bFunction\s*\(\s*["'`]/.test(src)) problems.push(`${rel}: eval or Function constructor`);
  if (/\bimportScripts\b|new\s+(?:Shared)?Worker\s*\(/.test(src)) problems.push(`${rel}: worker (not allowed by the CSP)`);
  if (!showFamilyMap) problems.push(`${rel}: JavaScript while ${MAP_OFF}`);
  const roles = SCRIPT_ROLES.filter((r) => r.re.test(rel));
  if (roles.length !== 1) problems.push(`${rel}: JavaScript file not in the allowlist (scripts/check-dist.mjs SCRIPT_ROLES)`);
  const plain = jsUnescape(src);
  for (const re of SECRET_PATTERNS) if (re.test(plain)) problems.push(`${rel}: contains ${re} (catalogue data outside the client data contract)`);
}
// JSON-like files that ship carry no note key either.
for (const f of files.filter((x) => /\.(?:json|webmanifest)$/.test(x))) {
  if (NOTE_KEY.test(readFileSync(f, 'utf8'))) problems.push(`${relative(dist, f)}: contains a note key`);
}
for (const r of SCRIPT_ROLES) {
  const n = jsFiles.filter((f) => r.re.test('/' + relative(dist, f))).length;
  if (n !== 1) problems.push(`expected exactly 1 ${r.role} script, found ${n}`);
}
for (const e of scriptEntries) {
  if (!SCRIPT_ROLES.some((r) => r.entry && r.re.test(e))) problems.push(`${e}: page script is not the family map entry`);
}
const reachable = new Set();
const queue = [...scriptEntries];
while (queue.length) {
  const s = queue.pop();
  if (reachable.has(s) || !existsSync(join(dist, s))) continue;
  reachable.add(s);
  for (const m of readFileSync(join(dist, s), 'utf8').matchAll(/["'`](?:\.\/|\/_astro\/)([\w.-]+\.js)["'`]/g)) queue.push(`/_astro/${m[1]}`);
}
for (const f of jsFiles) {
  const rel = '/' + relative(dist, f);
  if (!reachable.has(rel)) problems.push(`${rel}: JavaScript not loaded by any page`);
}
if (jsGzip > JS_GZIP_BUDGET) problems.push(`JavaScript is ${jsGzip} bytes gzip, budget ${JS_GZIP_BUDGET}`);
console.log(`check-dist: js ${jsFiles.length} files, ${jsRaw} bytes raw, ${jsGzip} bytes gzip (budget ${JS_GZIP_BUDGET})`);

// Cookies: no Set-Cookie headers or document.cookie anywhere in assets.
for (const f of files.filter((x) => /\.(?:js|mjs|html)$/.test(x))) {
  if (/document\.cookie/.test(readFileSync(f, 'utf8'))) problems.push(`${relative(dist, f)}: cookie access`);
}

console.log(
  `check-dist: ${htmlFiles.length} pages, ${markupFiles.length} markup files, ${executableScripts} executable scripts, ` +
  `${thirdPartyHosts} third-party hosts, ${forbiddenWords} forbidden words, ${brokenLinks} broken internal links`
);
if (problems.length) {
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
