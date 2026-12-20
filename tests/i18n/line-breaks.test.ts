// Line breaking and layout rules that the dictionaries and style sheets keep:
// zh headings wrap at ordinary CJK break opportunities, so every term that
// must stay whole is bound with a word joiner (U+2060); the tour's step list
// is never tied to :focus-within; the English dictionary carries no CJK text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const zh = JSON.parse(read('src/i18n/zh.json'));
const en = JSON.parse(read('src/i18n/en.json'));
const css = read('src/styles/global.css');
const mapCss = read('src/styles/family-map.css');
const WJ = '\u2060';

test('zh headings bind "AI 代理" so it never splits', () => {
  const headings = [zh.home.why[3].title, zh.home.groups.work.title, zh.projects.groups.work.title];
  for (const s of headings) {
    assert.ok(!s.includes('AI 代理'), s);
    assert.ok(s.includes(`AI\u00a0代${WJ}理`), s);
  }
});

test('zh headings bind the words a balanced wrap would otherwise split', () => {
  assert.ok(zh.home.h1.includes(`团${WJ}队`), zh.home.h1);
  assert.ok(zh.home.h1.includes(zh.home.h1Mark), 'the highlighted word still occurs in the headline');
  assert.ok(zh.home.why[2].title.includes(`离${WJ}开`), zh.home.why[2].title);
});

test('zh licence scope labels keep their words whole', () => {
  const s = zh.projects.license.scope;
  assert.ok(s.guiClients.includes(`客${WJ}户${WJ}端`), s.guiClients);
  assert.ok(s.officialClients.includes(`客${WJ}户${WJ}端`), s.officialClients);
  assert.ok(s.coreComponents.includes(`服${WJ}务${WJ}器`), s.coreComponents);
});

test('zh work intro: the agents run by OpenPRX take part in both', () => {
  assert.equal(zh.home.groups.work.lead, `人在 Ramflux 中交流，工作与决策保存在 Sylvode 中，OpenPRX 运行的 AI\u00a0代${WJ}理参与这两处的协作。Tensvode 在本地运行模型。`);
});

test('zh headings are not set keep-all (one long run would break at its last glyph)', () => {
  const rules = css.match(/:lang\(zh\)[^{]*\{[^}]*keep-all[^}]*\}/g) ?? [];
  for (const r of rules) assert.doesNotMatch(r.slice(0, r.indexOf('{')), /\bh[1-3]\b/, r);
});

test('the step list opens by class, not :focus-within, so focus moves never shift the layout', () => {
  assert.doesNotMatch(mapCss, /\.ft[^{]*focus-within/);
  assert.match(mapCss, /\.ft\.is-live:not\(\.is-open\)/);
});

test('the sticky offset under the header derives from one header-height property', () => {
  assert.match(css, /--hdr-h:\d+px;--hdr:var\(--hdr-h\)/);
  assert.match(css, /\.bar \.wrap\{[^}]*min-height:calc\(var\(--hdr-h\) - 1px\)/);
  assert.doesNotMatch(css, /--hdr:10[0-9]px/);
});

test('en.json contains no CJK text', () => {
  assert.doesNotMatch(JSON.stringify(en), /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]/);
});
