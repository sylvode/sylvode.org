// The Georgian dictionary and the rules that set Georgian text: every Latin
// word in ka.json is a name, an identifier or a technical term on the list
// below (so no English sentence is left untranslated), the text is Mkhedruli
// only (the self-hosted Georgian face covers exactly that block), no CJK; the
// English dictionary carries no Georgian or CJK text outside its locale names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const ka = JSON.parse(read('src/i18n/ka.json'));
const en = JSON.parse(read('src/i18n/en.json'));
const css = read('src/styles/global.css');

function strings(v: unknown, at = ''): [string, string][] {
  if (Array.isArray(v)) return v.flatMap((x, i) => strings(x, `${at}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => strings(x, at ? `${at}.${k}` : k));
  return typeof v === 'string' ? [[at, v]] : [];
}

// Latin text that stays Latin in Georgian copy: product and company names,
// platforms, protocols and formats, licence identifiers, addresses, and the
// few technical terms Georgian developers use untranslated.
const LATIN_PHRASES = ['Ramflux App Store', 'CC BY 4.0', 'pull request', 'SECURITY.md', 'sylvode.org', 'Sylvode LLC', 'local-first', 'peer-to-peer', 'ad-hoc'];
const LATIN_WORDS = new Set([
  'Sylvode', 'Ramflux', 'OpenPRX', 'OpenPR', 'Tensvode', 'Fluxpeer', 'PRX-WAF', 'PRX-SD', 'Fenfa', 'sylvode', 'openprx', 'ramfluxhq', 'fluxpeer',
  'GitHub', 'Cloudflare', 'Rust', 'Go', 'Swift', 'Kotlin', 'Signal', 'Telegram', 'Slack', 'WireGuard', 'Pingora', 'Rhai',
  'OWASP', 'CRS', 'ModSecurity', 'CrowdSec', 'WASM', 'MCP', 'CLI', 'SDK', 'REST', 'API', 'YARA', 'Linux', 'macOS', 'Windows',
  'iOS', 'Android', 'QR', 'SQLite', 'IP', 'AI', 'mesh', 'runner', 'tv', 'tv-train', 'LoRA', 'TLS', 'TCP', 'X25519MLKEM768', 'ML-DSA-65', 'FIPS'
]);
const LATIN_WORD = /[A-Za-z][A-Za-z0-9.‑-]*[A-Za-z0-9]|[A-Za-z]/g;
const CJK = /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]/;
const GEORGIAN_ANY = /[\u10a0-\u10ff\u1c90-\u1cbf\u2d00-\u2d2f]/;

test('ka.json: every Latin word is a name, identifier or listed technical term', () => {
  const found: string[] = [];
  for (const [at, s] of strings(ka)) {
    let rest = s;
    for (const p of LATIN_PHRASES) rest = rest.split(p).join(' ');
    for (const w of rest.match(LATIN_WORD) ?? []) if (!LATIN_WORDS.has(w.replace(/‑/g, '-'))) found.push(`${at}: ${w}`);
  }
  assert.deepEqual(found, []);
});

test('ka.json: Georgian text is Mkhedruli only, without CJK', () => {
  for (const [at, s] of strings(ka)) {
    assert.doesNotMatch(s, CJK, at);
    assert.doesNotMatch(s, /[\u10a0-\u10cf\u1c90-\u1cbf\u2d00-\u2d2f]/, `${at}: Asomtavruli, Mtavruli or Nuskhuri`);
  }
  assert.match(ka.home.h1, /^[\u10d0-\u10ff]/);
});

test('ka.json: a Latin name never breaks from its Georgian case ending', () => {
  for (const [at, s] of strings(ka)) assert.doesNotMatch(s, /[A-Za-z0-9]-[\u10d0-\u10ff]/, `${at}: use U+2011 before the ending`);
});

test('ka.json: privacy and terms state that the English version prevails', () => {
  const prevails = 'ეს გვერდი ინგლისური ტექსტის თარგმანია; შეუსაბამობის შემთხვევაში უპირატესობა ენიჭება ინგლისურ ვერსიას.';
  assert.ok(ka.privacy.intro.startsWith(prevails));
  assert.ok(ka.terms.intro.startsWith(prevails));
  assert.equal(ka.entity.values.country, 'საქართველო');
  assert.equal(ka.entity.values.city, 'თბილისი');
});

test('en.json contains no Georgian or CJK text outside the locale names', () => {
  const { meta, ...rest } = en;
  const text = JSON.stringify(rest);
  assert.doesNotMatch(text, GEORGIAN_ANY);
  assert.doesNotMatch(text, CJK);
  assert.doesNotMatch(JSON.stringify(meta), GEORGIAN_ANY);
});

test('Georgian face: self-hosted, variable 400-700, fetched only for Mkhedruli', () => {
  const face = css.match(/@font-face\{font-family:'Noto Sans Georgian';[^}]*\}/)?.[0] ?? '';
  assert.match(face, /src:url\(\/fonts\/noto-sans-georgian-wght\.woff2\) format\('woff2'\)/);
  assert.match(face, /font-weight:400 700/);
  assert.match(face, /unicode-range:U\+10D0-10FF\}/);
});

test('Georgian face: set on Georgian blocks and pages, never on a link (the switcher label elsewhere)', () => {
  const rules = css.match(/[^{}]+\{[^{}]*'Noto Sans Georgian'[^{}]*\}/g) ?? [];
  const uses = rules.filter((r) => !r.trimStart().startsWith('@font-face'));
  assert.equal(uses.length, 1, uses.join('\n'));
  assert.equal(uses[0].slice(0, uses[0].indexOf('{')).trim().replace(/^\/\*[\s\S]*?\*\/\s*/, ''), '[lang=ka]:not(a)');
});

test('Georgian labels: no tracking, no capitals (Mkhedruli has no case)', () => {
  const rule = css.match(/:is\(:lang\(zh\),:lang\(ka\)\) :is\(\.eyebrow[^{]*\{[^}]*\}/)?.[0] ?? '';
  assert.match(rule, /letter-spacing:0/);
  assert.match(rule, /text-transform:none/);
  for (const sel of ['.eyebrow', '.bgroup', '.entity dt', '.meta dt', '.ft-t', '.fm text']) assert.ok(rule.includes(sel), sel);
});
