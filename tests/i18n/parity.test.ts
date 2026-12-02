import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../../src/i18n/', import.meta.url);
const load = (code: string): unknown => JSON.parse(readFileSync(new URL(`${code}.json`, dir), 'utf8'));

// Every key path, with array positions as [i]; leaves are strings.
function paths(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => paths(v, `${prefix}[${i}]`));
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => paths(v, prefix ? `${prefix}.${k}` : k));
  }
  return [prefix];
}

const codes = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const english = new Set(paths(load('en')));

for (const code of codes.filter((c) => c !== 'en')) {
  test(`${code}.json has exactly the key set of en.json`, () => {
    const own = new Set(paths(load(code)));
    const missing = [...english].filter((p) => !own.has(p));
    const extra = [...own].filter((p) => !english.has(p));
    assert.deepEqual({ missing, extra }, { missing: [], extra: [] });
  });

  test(`${code}.json has no empty strings except the optional country note`, () => {
    const empty = paths(load(code)).filter((p) => p !== 'site.countryNote').filter((p) => {
      let v: any = load(code);
      for (const k of p.split(/\.|\[|\]/).filter(Boolean)) v = v[k];
      return typeof v === 'string' && v.trim() === '';
    });
    assert.deepEqual(empty, []);
  });
}

test('every locale listed in locales.ts has a dictionary and vice versa', () => {
  const src = readFileSync(new URL('locales.ts', dir), 'utf8');
  const listed = [...(src.match(/locales = \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...listed].sort(), [...codes].sort());
});

test('tour control: each visible label begins its accessible name (WCAG 2.5.3)', () => {
  for (const code of codes) {
    const t = (load(code) as any).home.map.tour;
    assert.ok(t.pause.startsWith(t.pauseShort), `${code} pause`);
    assert.ok(t.play.startsWith(t.playShort), `${code} play`);
  }
});

test('zh body copy binds "AI 代理" so it never splits across lines', () => {
  const zh = load('zh') as any;
  const body = [zh.home.groups.work.lead, zh.home.why[3].text, zh.about.whyText1, zh.about.whyText2, zh.projects.items.sylvode.role, zh.projects.items.openprx.role];
  for (const s of body) {
    assert.ok(!s.includes('AI 代理'), s);
    assert.ok(s.includes('AI 代⁠理'), s);
  }
});
