import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const dOf = (s: string) => [...s.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);

test('Mark.astro draws the same artwork as scripts/brand/mark.svg', () => {
  assert.deepEqual(dOf(read('src/components/Mark.astro')), dOf(read('scripts/brand/mark.svg')));
});

test('every brand SVG has the two-ring artwork once and no remote or scripted content', () => {
  const files = ['public/favicon.svg', 'scripts/brand/mark.svg', 'scripts/brand/mark-small.svg', 'scripts/brand/lockup.svg'];
  for (const f of files) {
    const s = read(f);
    // two rings = ring path (outer ring with gap, two circles) + tree path: 2 paths carry arcs
    const rings = dOf(s).filter((d) => d.includes('A'));
    assert.equal(rings.length, 2, `${f}: ring path and tree path`);
    assert.equal((rings[0].match(/M/g) || []).length, 3, `${f}: three ring sub-paths (outer ring, inner ring outer edge, hole)`);
    assert.doesNotMatch(s, /<script|href=|style=|<image/i, f);
  }
});

test('favicon and lockup use the site greens', () => {
  assert.match(read('public/favicon.svg'), /#1f6b45/);
  assert.match(read('public/favicon.svg'), /#6fbf8e/);
  assert.match(read('scripts/brand/lockup.svg'), /#1f6b45/);
});
