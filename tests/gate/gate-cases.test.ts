// The build gate (scripts/check-dist.mjs) against mutated copies of the built
// site: the clean copy passes, and every mutation fails with the rule that
// names it. Needs dist/ (run `npm run build` first); skipped without it.
// Cases about the family map's script and data need a build with the map
// (`showFamilyMap` on in src/config/projects.ts) and are skipped without it;
// cases marked `off` check that a build without the map stays script-free.
// The home page's product cards (`showHomeProducts`) work the same way.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { projects, showFamilyMap, showHomeProducts } from '../../src/config/projects.ts';

const root = new URL('../../', import.meta.url).pathname;
const dist = join(root, 'dist');
const gate = join(root, 'scripts/check-dist.mjs');
const skip = !existsSync(join(dist, 'index.html')) && 'dist/ not built';

type Mutation = (dir: string) => void;
interface Case {
  name: string;
  mutate: Mutation;
  expect: RegExp;
  /** Only for a build with the family map on, or only for one with it off. */
  map?: 'on' | 'off';
  /** Only for a build with the home product cards on, or only for one with them off. */
  products?: 'on' | 'off';
}

const edit = (file: string, fn: (s: string) => string): Mutation => (dir) => {
  const p = join(dir, file);
  const before = readFileSync(p, 'utf8');
  const after = fn(before);
  assert.notEqual(after, before, `mutation did not apply to ${file}`);
  writeFileSync(p, after);
};
const inject = (file: string, snippet: string) => edit(file, (s) => s.replace('</main>', `${snippet}</main>`));
const astro = (dir: string, re: RegExp) => readdirSync(join(dir, '_astro')).find((f) => re.test(f))!;
const appendJs = (code: string, which = /^FamilyMap\..*\.js$/): Mutation => (dir) => appendFileSync(join(dir, '_astro', astro(dir, which)), code);
const appendCss = (code: string): Mutation => (dir) => appendFileSync(join(dir, '_astro', astro(dir, /^Base\..*\.css$/)), code);
const enc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const mapJson = (dir: string) => {
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  return html.match(/ data-map="([^"]*)"/)![1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
};
const editMap = (fn: (d: any) => void): Mutation => (dir) => {
  const d = JSON.parse(mapJson(dir));
  fn(d);
  edit('index.html', (s) => s.replace(/ data-map="[^"]*"/, () => ` data-map="${enc(JSON.stringify(d))}"`))(dir);
};
const LEGAL_DD = '<dd itemprop="legalName">Sylvode LLC</dd>';

// G1-G10: inputs an earlier, regular-expression version of the gate missed.
const bypasses: Case[] = [
  { name: 'G1 slash before the attribute', mutate: inject('about/index.html', '<a/href="javascript:alert(1)">x</a>'), expect: /script URL in <a href>/ },
  { name: 'G2 iframe src with &colon;', mutate: inject('about/index.html', '<iframe src="javascript&colon;alert(1)"></iframe>'), expect: /script URL in <iframe src>/ },
  { name: 'G2 embed src with &colon;', mutate: inject('about/index.html', '<embed src="javascript&colon;alert(1)">'), expect: /script URL in <embed src>/ },
  { name: 'G2 area href with &NewLine;', mutate: inject('about/index.html', '<area href="java&NewLine;script:alert(1)">'), expect: /script URL in <area href>/ },
  { name: 'G2 a href with &Tab;', mutate: inject('about/index.html', '<a href="java&Tab;script&colon;alert(1)">x</a>'), expect: /script URL in <a href>/ },
  { name: 'G3 object data', mutate: inject('about/index.html', '<object data="javascript:alert(1)"></object>'), expect: /script URL in <object data>/ },
  { name: 'G4 unquoted remote img', mutate: inject('about/index.html', '<img src=https://evil.example/x.png alt="">'), expect: /third-party resource <img src="https:\/\/evil\.example/ },
  { name: 'G4 img with slash separator', mutate: inject('about/index.html', '<img/src="https://evil.example/x.png">'), expect: /third-party resource <img src=/ },
  { name: 'G4 input type=image', mutate: inject('about/index.html', '<input type="image" src="https://evil.example/x.png">'), expect: /third-party resource <input src=/ },
  { name: 'G4 SVG feImage', mutate: inject('about/index.html', '<svg><filter id="f"><feImage href="https://evil.example/x.png"/></filter></svg>'), expect: /third-party resource <feimage href=/ },
  { name: 'G4 a ping', mutate: inject('about/index.html', '<a href="/" ping="https://evil.example/p">x</a>'), expect: /third-party resource <a ping=/ },
  { name: 'G5 single-quoted data-map on About', mutate: inject('about/index.html', `<div data-map='{"groups":[]}'></div>`), expect: /data-map outside the home pages/ },
  { name: 'G5 unquoted data-map on About', mutate: inject('about/index.html', '<div data-map=x></div>'), expect: /data-map outside the home pages/ },
  {
    name: 'G5 duplicate data-map before the real one',
    mutate: edit('index.html', (s) => s.replace('<figure class="mapfig" ', `<figure class="mapfig" data-map='{"groups":[]}' `)),
    expect: /repeats attribute data-map/, map: 'on'
  },
  { name: 'G5 data-map on another element of home', mutate: inject('index.html', '<div data-map=x></div>'), expect: /data-map on <div> other than figure\.mapfig/, map: 'on' },
  { name: 'G6 &nbsp; in the name', mutate: inject('projects/index.html', '<p>Sylvode&nbsp;LLC</p>'), expect: /in visible text outside the company panel/ },
  { name: 'G6 name split by markup', mutate: inject('projects/index.html', '<p>Sylvode <b>LLC</b></p>'), expect: /in visible text outside the company panel/ },
  { name: 'G6 &#32; in the name', mutate: inject('projects/index.html', '<p>Sylvode&#32;LLC</p>'), expect: /in visible text outside the company panel/ },
  { name: 'G6 name in the footer with &nbsp;', mutate: edit('projects/index.html', (s) => s.replace('</footer>', '<span>Sylvode&nbsp;LLC</span></footer>')), expect: /in the footer/ },
  {
    name: 'G6 name in the meta description',
    mutate: edit('projects/index.html', (s) => s.replace('<meta name="description" content="', '<meta name="description" content="Sylvode LLC. ')),
    expect: /in visible text outside the company panel/
  },
  { name: 'G7 hidden legal name in the About panel', mutate: edit('about/index.html', (s) => s.replace(LEGAL_DD, '<dd hidden itemprop="legalName">Sylvode LLC</dd>')), expect: /lacks the visible legal name/ },
  { name: 'G7 aria-hidden legal name', mutate: edit('about/index.html', (s) => s.replace(LEGAL_DD, '<dd aria-hidden="true" itemprop="legalName">Sylvode LLC</dd>')), expect: /lacks the visible legal name/ },
  { name: 'G7 legal name under a hiding class', mutate: edit('about/index.html', (s) => s.replace(LEGAL_DD, '<dd class="fm-vh" itemprop="legalName">Sylvode LLC</dd>')), expect: /lacks the visible legal name/ },
  { name: 'G8 JSON note and public:false in JS', mutate: appendJs(`;JSON.parse('{"note":"x","public":false}');`), expect: /note.*catalogue data outside the client data contract/, map: 'on' },
  { name: 'G8 escaped note key in JS', mutate: appendJs(`;JSON.parse('{"no\\x74e":"x"}');`), expect: /note.*catalogue data outside the client data contract/, map: 'on' },
  { name: 'G8 relation literal in JS', mutate: appendJs(';var r={from:"ramflux",to:"dist",both:!1};'), expect: /from\|to.*catalogue data outside the client data contract/, map: 'on' },
  { name: 'G9 script in a .htm file', mutate: (d) => writeFileSync(join(d, 'x.htm'), '<script>alert(1)</script>'), expect: /x\.htm: <script> in a non-HTML markup file/ },
  { name: 'G9 script in an SVG', mutate: edit('icons/arrow-right.svg', (s) => s.replace('</svg>', '<script>alert(1)</script></svg>')), expect: /arrow-right\.svg: <script> in a non-HTML markup file/ },
  { name: 'G9 script in an XML file', mutate: edit('sitemap-0.xml', (s) => s.replace('</urlset>', '<script xmlns="http://www.w3.org/1999/xhtml">alert(1)</script></urlset>')), expect: /sitemap-0\.xml: <script> in a non-HTML markup file/ },
  {
    name: 'G9 iframe srcdoc',
    mutate: inject('about/index.html', '<iframe srcdoc="&lt;script type=module src=/_astro/x.js&gt;&lt;/script&gt;"></iframe>'),
    expect: /srcdoc on <iframe>/
  },
  { name: 'G10 escaped remote @import in CSS', mutate: appendCss('@import url("https:\\2f\\2f evil.example/x.css");'), expect: /remote URL in CSS/ },
  { name: 'G10 escaped remote url() in CSS', mutate: appendCss('.x{background:url(https\\3a\\2f\\2f evil.example/x.png)}'), expect: /remote URL in CSS/ }
];

// Rules that held before; they must keep holding with the parser.
const regressions: Case[] = [
  { name: 'inline script', mutate: inject('about/index.html', '<script>alert(1)</script>'), expect: /inline script/ },
  { name: 'entry module on About', mutate: (d) => inject('about/index.html', `<script type="module" src="/_astro/${astro(d, /^FamilyMap\./)}"></script>`)(d), expect: /on a page other than home/, map: 'on' },
  { name: 'javascript: mixed case', mutate: inject('about/index.html', '<a href="JaVaScRiPt:alert(1)">x</a>'), expect: /script URL/ },
  { name: 'javascript: numeric entity', mutate: inject('about/index.html', '<a href="&#106;avascript:alert(1)">x</a>'), expect: /script URL/ },
  { name: 'javascript: &#9;', mutate: inject('about/index.html', '<a href="java&#9;script:alert(1)">x</a>'), expect: /script URL/ },
  { name: 'javascript: unquoted', mutate: inject('about/index.html', '<a href=javascript:alert(1)>x</a>'), expect: /script URL/ },
  { name: 'event handler', mutate: inject('about/index.html', '<p/onclick="x()">x</p>'), expect: /inline event handler attribute onclick/ },
  { name: 'remote srcset', mutate: inject('about/index.html', '<img srcset="https://evil.example/a.png 2x" alt="">'), expect: /third-party resource <img srcset=/ },
  { name: 'single-quoted poster', mutate: inject('about/index.html', `<video poster='https://evil.example/p.png'></video>`), expect: /third-party resource <video poster=/ },
  { name: 'SVG image href', mutate: inject('about/index.html', '<svg><image href="https://evil.example/x.png"/></svg>'), expect: /third-party resource <image href=/ },
  { name: 'data: image', mutate: inject('about/index.html', '<img src="data:image/png;base64,AAAA" alt="">'), expect: /data: URL in <img src>/ },
  { name: 'inline style attribute', mutate: inject('about/index.html', '<p style="color:red">x</p>'), expect: /inline style/ },
  { name: 'data-map extra key', mutate: editMap((d) => (d.extra = 1)), expect: /data-map rejected/, map: 'on' },
  { name: 'data-map note field', mutate: editMap((d) => (d.relations[0].note = 'x')), expect: /data-map contains "note" or "public"/, map: 'on' },
  { name: 'data-map public flag', mutate: editMap((d) => (d.relations[0].public = false)), expect: /data-map contains "note" or "public"/, map: 'on' },
  {
    name: 'data-map relation not declared in projects.ts',
    mutate: editMap((d) => d.relations.push({ from: 'dist', to: 'fluxpeer', both: false, textKey: 'x' })),
    expect: /data-map relations differ from the public relations/, map: 'on'
  },
  { name: 'data-map product renamed', mutate: editMap((d) => (d.products[0].id = 'other')), expect: /data-map products differ/, map: 'on' },
  { name: 'data-map on About (double quotes)', mutate: inject('about/index.html', '<div data-map="{}"></div>'), expect: /data-map outside the home pages/ },
  { name: 'legal name in the footer', mutate: edit('projects/index.html', (s) => s.replace('</footer>', 'Sylvode LLC</footer>')), expect: /in the footer/ },
  { name: 'legal name in body text', mutate: inject('projects/index.html', '<p>Sylvode LLC</p>'), expect: /in visible text outside the company panel/ },
  { name: 'About panel without the legal name', mutate: edit('about/index.html', (s) => s.replace(LEGAL_DD, '<dd itemprop="legalName">Sylvode</dd>')), expect: /lacks the visible legal name/ },
  { name: 'About panel removed', mutate: edit('about/index.html', (s) => s.replace('<div class="entity"', '<div class="entityx"')), expect: /company panel missing/ },
  { name: 'zh About panel without the city', mutate: edit('zh/about/index.html', (s) => s.replace('<dd>第比利斯</dd>', '<dd>其他</dd>')), expect: /registration city/ },
  { name: 'note: in JS', mutate: appendJs(';var o={note:1};'), expect: /note.*catalogue data outside the client data contract/, map: 'on' },
  { name: 'public:!1 in JS', mutate: appendJs(';var o={public:!1};'), expect: /public.*catalogue data outside the client data contract/, map: 'on' },
  { name: 'extra JS file', mutate: (d) => writeFileSync(join(d, '_astro', 'extra.AbCdEfGh.js'), ''), expect: /not in the allowlist/ },
  { name: 'JS gzip budget', mutate: appendJs(`;var z="${Array.from({ length: 40000 }, (_, i) => ((i * 2654435761) >>> 0).toString(36)).join('')}";`), expect: /JavaScript is \d+ bytes gzip/, map: 'on' },
  { name: 'file type not allowed', mutate: (d) => writeFileSync(join(d, 'notes.md'), 'x'), expect: /notes\.md: file type not allowed/ },
  { name: 'shell script shipped as install.sh', mutate: (d) => writeFileSync(join(d, 'install.sh'), '#!/bin/sh\n'), expect: /install\.sh: file type not allowed/ },
  { name: 'arbitrary shell script shipped', mutate: (d) => writeFileSync(join(d, 'other.sh'), '#!/bin/sh\n'), expect: /other\.sh: file type not allowed/ },
  { name: 'shell script rule in _redirects', mutate: (d) => appendFileSync(join(d, '_redirects'), '\n/*.sh https://example.org/x.sh 302\n'), expect: /_redirects: shell-script redirect rule not allowed/ },
  { name: 'base element', mutate: inject('about/index.html', '<base href="https://evil.example/">'), expect: /<base> element/ },
  { name: 'three.js licence missing', mutate: (d) => rmSync(join(d, 'licenses', 'MIT-three.js.txt')), expect: /missing licenses\/MIT-three\.js\.txt/, map: 'on' }
];

// Home: the hero's projects panel links every project to its panel on the
// Projects page; the product cards below it follow their switch.
const home: Case[] = [
  { name: 'hero row link without a target', mutate: edit('zh/projects/index.html', (s) => s.replace(' id="dist"', '')), expect: /hero row link \/zh\/projects\/#dist has no target/ },
  { name: 'hero row missing', mutate: edit('index.html', (s) => s.replace(/<a class="brow" href="\/projects\/#sd">/, '<a href="/projects/#sd">')), expect: /hero projects panel links .*expected/ },
  {
    name: 'product card on home with the products off',
    mutate: inject('index.html', '<a class="pcard" href="/projects/#dist">Dist</a>'),
    expect: /product cards while the home products are off/,
    products: 'off'
  },
  { name: 'product card missing on home', mutate: edit('zh/index.html', (s) => s.replace('<a class="pcard"', '<a class="pcardx"')), expect: new RegExp(`expected ${projects.length} product cards, found ${projects.length - 1}`), products: 'on' }
];

// The Georgian locale: the same rules hold on /ka/, and the page set is five per locale plus the 404.
const georgian: Case[] = [
  { name: 'ka About panel without the city', mutate: edit('ka/about/index.html', (s) => s.replace('<dd>თბილისი</dd>', '<dd>სხვა</dd>')), expect: /ka\/about\/index\.html: company panel lacks the registration city/ },
  { name: 'ka About panel without the country', mutate: edit('ka/about/index.html', (s) => s.replace('<dd>საქართველო</dd>', '<dd>სხვა</dd>')), expect: /ka\/about\/index\.html: company panel lacks the registration country/ },
  { name: 'ka About without the security section', mutate: edit('ka/about/index.html', (s) => s.replace('id="security"', 'id="sec"')), expect: /ka\/about\/index\.html: About page lacks a section with id="security"/ },
  { name: 'legal name in ka body text', mutate: inject('ka/projects/index.html', '<p>Sylvode LLC</p>'), expect: /ka\/projects\/index\.html: "Sylvode LLC" in visible text outside the company panel/ },
  { name: 'link to /ka/contact/', mutate: inject('ka/about/index.html', '<a href="/ka/contact/">x</a>'), expect: /ka\/about\/index\.html: link to the removed Contact page/ },
  { name: 'legacy openprx.dev link', mutate: inject('projects/index.html', '<a href="https://openprx.dev/prx">x</a>'), expect: /forbidden term/ },
  { name: 'legacy PRX-WAF name', mutate: inject('projects/index.html', '<p>PRX-WAF</p>'), expect: /forbidden term/ },
  { name: 'Georgian pricing word', mutate: inject('ka/projects/index.html', '<p>ფასები</p>'), expect: /ka\/projects\/index\.html: forbidden term/ },
  { name: 'entry module on ka About', mutate: (d) => inject('ka/about/index.html', `<script type="module" src="/_astro/${astro(d, /^FamilyMap\./)}"></script>`)(d), expect: /ka\/about\/index\.html: script .* on a page other than home/, map: 'on' },
  { name: 'ka home without its module', mutate: edit('ka/index.html', (s) => s.replace(/<script type="module"[^>]*><\/script>/, '')), expect: /ka\/index\.html: expected exactly 1 module script/, map: 'on' },
  { name: 'ka page missing', mutate: (d) => rmSync(join(d, 'ka/terms/index.html')), expect: /page ka\/terms\/index\.html missing/ },
  { name: 'page outside the expected set', mutate: (d) => { mkdirSync(join(d, 'ka/extra'), { recursive: true }); writeFileSync(join(d, 'ka/extra/index.html'), readFileSync(join(d, 'ka/terms/index.html'))); }, expect: /ka\/extra\/index\.html: page not in the expected set/ },
  { name: 'Georgian capitals in ka page', mutate: inject('ka/index.html', '<p>ᲡᲐᲛᲣᲨᲐᲝ</p>'), expect: /ka\/index\.html: Georgian capitals \(Mtavruli\)/ },
  { name: 'Georgian capitals in the map', mutate: edit('ka/index.html', (s) => s.replace('სამუშაო: ადამიანები, აგენტები და მოდელები</text>', 'ᲡᲐᲛᲣᲨᲐᲝ</text>')), expect: /ka\/index\.html: Georgian capitals \(Mtavruli\)/, map: 'on' },
  { name: 'Georgian font missing', mutate: (d) => rmSync(join(d, 'fonts/noto-sans-georgian-wght.woff2')), expect: /missing fonts\/noto-sans-georgian-wght\.woff2/ },
  { name: 'Georgian font licence missing', mutate: (d) => rmSync(join(d, 'licenses/OFL-NotoSansGeorgian.txt')), expect: /missing licenses\/OFL-NotoSansGeorgian\.txt/ }
];

// A build with the family map off ships no script, no map data and no three.js
// licence text; each of these brings one back.
const mapOff: Case[] = [
  {
    name: 'module script on home with the map off',
    mutate: inject('index.html', '<script type="module" src="/_astro/FamilyMap.astro_astro_type_script_index_0_lang.AbCdEfGh.js"></script>'),
    expect: /executable script while the family map is off/,
    map: 'off'
  },
  { name: 'data-map on home with the map off', mutate: inject('zh/index.html', '<figure class="mapfig" data-map="{}"></figure>'), expect: /data-map while the family map is off/, map: 'off' },
  { name: 'JS file with the map off', mutate: (d) => writeFileSync(join(d, '_astro', 'flow-scene.AbCdEfGh.js'), ''), expect: /JavaScript while the family map is off/, map: 'off' },
  { name: 'three.js licence with the map off', mutate: (d) => writeFileSync(join(d, 'licenses', 'MIT-three.js.txt'), 'MIT'), expect: /MIT-three\.js\.txt ships while the family map is off/, map: 'off' }
];

const run = (dir: string) => spawnSync(process.execPath, [gate, dir], { encoding: 'utf8' });

test('gate: the clean build passes', { skip }, () => {
  const r = run(dist);
  assert.equal(r.status, 0, r.stderr);
});

const skipFor = (c: Case) =>
  skip ||
  (c.map === 'on' && !showFamilyMap && 'needs a build with the family map (showFamilyMap is off)') ||
  (c.map === 'off' && showFamilyMap && 'checks a build without the family map (showFamilyMap is on)') ||
  (c.products === 'on' && !showHomeProducts && 'needs a build with the home product cards (showHomeProducts is off)') ||
  (c.products === 'off' && showHomeProducts && 'checks a build without the home product cards (showHomeProducts is on)');

for (const c of [...bypasses, ...regressions, ...home, ...mapOff, ...georgian]) {
  test(`gate fails: ${c.name}`, { skip: skipFor(c) }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'gate-case-'));
    try {
      cpSync(dist, dir, { recursive: true });
      c.mutate(dir);
      const r = run(dir);
      assert.equal(r.status, 1, `gate passed; stdout: ${r.stdout}`);
      assert.match(r.stderr, c.expect);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
