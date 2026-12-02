// The build gate's HTML tokenizer (scripts/html-tokens.mjs). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attr, classes, elements, normalizeText, parseTree, textOf, tokenize } from '../../scripts/html-tokens.mjs';

const starts = (html: string): any[] => tokenize(html).filter((t: any) => t.type === 'start');

test('attributes: "/" separates, values may be unquoted, quoted values may touch', () => {
  const [a] = starts('<a/href="javascript:x"/title=t>');
  assert.equal(a.name, 'a');
  assert.deepEqual(a.attrs.map((x: any) => [x.name, x.value]), [['href', 'javascript:x'], ['title', 't']]);
  const [img] = starts('<IMG SRC=https://e.example/x.png alt="a"title=\'b\'>');
  assert.equal(img.name, 'img');
  assert.deepEqual(img.attrs.map((x: any) => [x.name, x.value]), [['src', 'https://e.example/x.png'], ['alt', 'a'], ['title', 'b']]);
  const [fe] = starts('<feImage href="x"/>');
  assert.equal(fe.name, 'feimage');
  assert.equal(fe.selfClosing, true);
});

test('character references are decoded with the full table, attribute rules for attributes', () => {
  const [a] = starts('<a href="java&Tab;script&colon;x&NewLine;" title="a&amp=b &lt;c&gt;" data-x="&#106;&#x61;">');
  assert.equal(attr(a, 'href'), 'java\tscript:x\n');
  assert.equal(attr(a, 'title'), 'a&amp=b <c>');
  assert.equal(attr(a, 'data-x'), 'ja');
  const t = parseTree('<p>Sylvode&nbsp;LLC &#32;x</p>');
  assert.equal(normalizeText(textOf(t)), 'Sylvode LLC x');
});

test('duplicate attributes are flagged and the first one wins', () => {
  const [f] = starts(`<figure data-map='{"a":1}' class="mapfig" data-map="{}">`);
  assert.deepEqual(f.duplicates, ['data-map']);
  assert.equal(attr(f, 'data-map'), '{"a":1}');
});

test('raw text, comments and CDATA', () => {
  const toks = tokenize('<script>var s="<a href=x>";</script><!-- <img src=y> --><title><b>t</b></title><![CDATA[<i>]]>');
  assert.deepEqual(toks.filter((t: any) => t.type === 'start').map((t: any) => t.name), ['script', 'title']);
  assert.ok(tokenize('<script>never closed').some((t: any) => t.type === 'unterminated'));
  assert.deepEqual(parseTree('<style>x').unterminated, ['style']);
});

test('tree: void elements, implied dd end tags, self-closing inside svg, classes', () => {
  const t = parseTree('<dl><dt>a<dd class=" x  y ">1<dd>2</dl><img src=a><svg><path d="M0"/><text>t</text></svg><p>z</p>');
  const els = elements(t);
  const dds = els.filter((e: any) => e.name === 'dd');
  assert.equal(dds.length, 2);
  assert.equal(dds[1].parent.name, 'dl');
  assert.deepEqual(classes(dds[0]), ['x', 'y']);
  const text = els.find((e: any) => e.name === 'text');
  assert.equal(text.parent.name, 'svg');
  assert.equal(els.find((e: any) => e.name === 'p').parent.type, 'root');
});

test('textOf skips head, script, style and template; normalizeText drops invisible characters', () => {
  const t = parseTree('<head><title>h</title></head><body>a<script>s</script><template>t</template><b>b</b></body>');
  assert.equal(normalizeText(textOf(t)), 'a b');
  assert.equal(normalizeText('Syl­vode​   LLC'), 'Sylvode LLC');
  assert.equal(normalizeText('Ｓylvode LLC'), 'Sylvode LLC');
});
