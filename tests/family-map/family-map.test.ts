// Unit tests for the family map and the product pictograms. Run: npm test
// (Node 22.18+ or 23.6+ runs TypeScript test files without a loader.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import {
  buildScene,
  fmt,
  productIcon,
  relationChain,
  rowSpans,
  SOLIDS,
  rowOrder,
  splitLabel,
  type El,
  type MapProject,
  type MapRelation,
  type Variant
} from '../../src/components/family-map/geometry.ts';
import { edgeLabelLines, textResolver, type FamilyMapCopy } from '../../src/components/family-map/copy.ts';
import {
  FADE_S,
  fadeFactor,
  FRAME_MS,
  flowModel,
  insetPolygon,
  inView,
  isoBox,
  manualRestAfter,
  MANUAL_TRIPS,
  parsePath,
  stepLabel,
  triangulate,
  VIEW_SHARE,
  VIEW_THRESHOLDS,
  wakeDelay,
  WAKE_EARLY_MS
} from '../../src/components/family-map/flow.ts';
import { drawnRelations, mapData, parseMapData } from '../../src/components/family-map/map-data.ts';
import { captionText, resolveTour } from '../../src/components/family-map/tour.ts';
import { projects, relations, groupOrder, tour } from '../../src/config/projects.ts';
import en from '../../src/i18n/en.json' with { type: 'json' };

// The real catalogue and dictionary. The relations add two non-public
// fixtures, so every test also proves non-public relations are filtered out.
const nonPublic: (MapRelation & { note: string })[] = [
  { from: 'fenfa', to: 'fluxpeer', both: false, public: false, note: 'fixture note one' },
  { from: 'prx-sd', to: 'openprx', both: true, public: false, note: 'fixture note two' }
];
const catProjects: MapProject[] = projects;
const catRelations: MapRelation[] = [...relations, ...nonPublic];
const catGroupOrder = groupOrder;
const mapCopy: FamilyMapCopy = en.home.map;

const scene = (variant: Variant, relations: MapRelation[] = catRelations, projects = catProjects) => {
  const pub = relations.filter((r) => r.public);
  return buildScene(variant, projects, relations, catGroupOrder, (i) => edgeLabelLines(mapCopy, pub[i]).length);
};

interface Shape {
  cls: string;
  nums: number[];
  text?: string;
}

// Minimal reader for the provided drawings: one element per tag, attributes in double quotes.
function readReference(file: string): { width: number; height: number; shapes: Shape[] } {
  const svg = readFileSync(new URL(file, import.meta.url), 'utf8');
  const [, , , width, height] = svg.match(/viewBox="([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)"/)!.map(Number);
  const shapes: Shape[] = [];
  for (const m of svg.matchAll(/<(path|circle|rect|text)\b([^>]*?)\/?>(?:([^<]*)<\/text>)?/g)) {
    const attr = (n: string) => m[2].match(new RegExp(`\\b${n}="([^"]*)"`))?.[1];
    const cls = attr('class')!;
    let nums: number[];
    if (m[1] === 'path') nums = (attr('d')!.match(/-?[\d.]+/g) ?? []).map(Number);
    else if (m[1] === 'circle') nums = ['cx', 'cy', 'r'].map((n) => Number(attr(n)));
    else if (m[1] === 'rect') nums = ['x', 'y', 'width', 'height', 'rx'].map((n) => Number(attr(n)));
    else nums = ['x', 'y'].map((n) => Number(attr(n)));
    shapes.push({ cls, nums, text: m[1] === 'text' ? m[3] : undefined });
  }
  return { width, height, shapes };
}

function generated(variant: Variant): Shape[] {
  const resolve = textResolver(catProjects, catRelations, mapCopy, 'en');
  return scene(variant).elements.map((e: El): Shape => {
    switch (e.tag) {
      case 'path':
        return { cls: e.cls, nums: (e.d.match(/-?[\d.]+/g) ?? []).map(Number) };
      case 'circle':
        return { cls: e.cls, nums: [e.cx, e.cy, e.r] };
      case 'rect':
        return { cls: e.cls, nums: [e.x, e.y, e.width, e.height, e.rx] };
      case 'text':
        return { cls: e.cls, nums: [e.x, e.y], text: resolve(e.text) };
    }
  });
}

// Every reference element must have a generated element of the same class
// (and text) whose coordinates all lie within `tol` px, and vice versa.
function assertMatches(variant: Variant, file: string, tol: number) {
  const ref = readReference(file);
  const gen = generated(variant);
  const s = scene(variant);
  assert.equal(s.width, ref.width, 'viewBox width');
  assert.equal(s.height, ref.height, 'viewBox height');
  assert.equal(gen.length, ref.shapes.length, 'element count');
  const free = [...gen];
  let worst = 0;
  for (const r of ref.shapes) {
    let best = -1;
    let bestDev = Infinity;
    free.forEach((g, i) => {
      if (g.cls !== r.cls || g.text !== r.text || g.nums.length !== r.nums.length) return;
      const dev = Math.max(...g.nums.map((n, k) => Math.abs(n - r.nums[k])));
      if (dev < bestDev) {
        bestDev = dev;
        best = i;
      }
    });
    assert.ok(best >= 0 && bestDev <= tol, `${variant}: no match within ${tol}px for ${r.cls} ${r.text ?? ''} ${r.nums.join(' ')} (best ${bestDev})`);
    // The zones are inset by half a pixel on purpose; everything else must
    // agree to the drawings' one-decimal rounding.
    if (r.cls !== 'fm-zone') worst = Math.max(worst, bestDev);
    free.splice(best, 1);
  }
  return worst;
}

test('wide drawing matches family-map.svg within 2 px', () => {
  const worst = assertMatches('wide', './reference-wide.svg', 2);
  assert.ok(worst <= 0.15, `worst deviation outside the zones ${worst}`);
});

test('narrow drawing matches family-map-narrow.svg within 2 px', () => {
  const worst = assertMatches('narrow', './reference-narrow.svg', 2);
  assert.ok(worst <= 0.15, `worst deviation outside the zones ${worst}`);
});

test('drawn edges equal the public relations, in both drawings', () => {
  const pub = catRelations.filter((r) => r.public);
  for (const v of ['wide', 'narrow'] as const) {
    const s = scene(v);
    const drawn = s.edges.map((e) => `${e.from}>${e.to}:${e.both}`).sort();
    assert.deepEqual(drawn, pub.map((r) => `${r.from}>${r.to}:${r.both}`).sort());
    const count = (cls: string) => s.elements.filter((e) => e.cls === cls).length;
    assert.equal(count('fm-wire'), pub.length);
    assert.equal(count('fm-arrow'), pub.filter((r) => !r.both).length);
    assert.equal(count('fm-dot'), pub.reduce((n, r) => n + (r.both ? 2 : 1), 0));
    assert.equal(count('fm-edge'), pub.reduce((n, r) => n + edgeLabelLines(mapCopy, r).length, 0));
  }
});

test('non-public relations are never drawn', () => {
  const s = scene('wide');
  assert.ok(!s.edges.some((e) => (e.from === 'ramflux' && e.to === 'sylvode') || e.from === 'prx-waf'));
});

test('a relation that becomes public appears; one that stops being public disappears', () => {
  const noEdges = catRelations.map((r) => ({ ...r, public: false }));
  assert.equal(scene('wide', noEdges).edges.length, 0);
  assert.equal(scene('wide', noEdges).elements.filter((e) => e.cls === 'fm-wire').length, 0);
  const one = catRelations.map((r, i) => ({ ...r, public: i === 0 }));
  assert.deepEqual(scene('narrow', one).edges.map((e) => [e.from, e.to]), [['sylvode', 'openprx']]);
});

test('a public relation that cannot be drawn in a row fails the build', () => {
  // A Sylvode -> Ramflux edge closes a cycle with the two current edges.
  const cycle = [...catRelations, { from: 'sylvode', to: 'ramflux', both: false, public: true, textKey: 'home.map.edge.x' }];
  assert.throws(() => scene('wide', cycle), /cycle/);
  const branch = [...catRelations, { from: 'openprx', to: 'tensvode', both: false, public: true, textKey: 'provider' }];
  assert.throws(() => relationChain(catProjects, branch, catGroupOrder), /more than two public relations/);
  const cross = [...catRelations, { from: 'fenfa', to: 'openprx', both: false, public: true, textKey: 'home.map.edge.x' }];
  assert.throws(() => scene('wide', cross), /crosses groups/);
});

test('row order keeps the chain first, then Tensvode, with infra in catalogue order', () => {
  const work = catProjects.filter((p) => p.group === 'work');
  const pub = catRelations.filter((r) => r.public);
  assert.deepEqual(rowOrder(work, pub).map((p) => p.id), ['sylvode', 'openprx', 'ramflux', 'tensvode']);
  const infra = catProjects.filter((p) => p.group === 'infra');
  assert.deepEqual(rowOrder(infra, []).map((p) => p.id), ['fluxpeer', 'prx-waf', 'prx-sd', 'fenfa']);
});

test('every product has its solids and only the eight products are drawn', () => {
  const s = scene('wide');
  const resolve = textResolver(catProjects, catRelations, mapCopy, 'en');
  const names = s.elements.filter((e) => e.cls === 'fm-name').map((e) => (e.tag === 'text' ? resolve(e.text) : ''));
  assert.deepEqual(names.sort(), ['Fenfa', 'Fluxpeer', 'OpenPRX', 'PRX-SD', 'PRX-WAF', 'Ramflux', 'Sylvode', 'Tensvode']);
  const unknown = [...catProjects, { id: 'not-a-product', name: 'Not a product', group: 'infra', repo: 'https://example.org/x', textKey: 'notAProduct' }];
  assert.throws(() => scene('wide', catRelations, unknown), /no solids/);
});

test('group captions: capitals in English, Georgian keeps Mkhedruli (no Mtavruli)', () => {
  const ref = { kind: 'group', group: 'work' } as Parameters<ReturnType<typeof textResolver>>[0];
  const ka = { ...mapCopy, groupWork: 'სამუშაო: ადამიანები, აგენტები და მოდელები' };
  assert.equal(textResolver(catProjects, catRelations, mapCopy, 'en')(ref), mapCopy.groupWork.toUpperCase());
  assert.equal(textResolver(catProjects, catRelations, ka, 'ka')(ref), 'სამუშაო: ადამიანები, აგენტები და მოდელები');
  assert.doesNotMatch(textResolver(catProjects, catRelations, ka, 'ka')(ref), /[\u1c90-\u1cbf]/);
});

test('helpers', () => {
  assert.equal(fmt(257.9422863), '257.9');
  assert.equal(fmt(-0.01), '0');
  assert.equal(fmt(180), '180');
  assert.deepEqual(splitLabel('delivers tasks and events'), ['delivers tasks', 'and events']);
  assert.deepEqual(splitLabel('agents take part in conversations'), ['agents take part', 'in conversations']);
  assert.deepEqual(splitLabel('single'), ['single']);
});

test('missing dictionary keys fail loudly', () => {
  const copy = { ...mapCopy, job: { ...mapCopy.job, fenfa: '' } };
  const resolve = textResolver(catProjects, catRelations, copy, 'en');
  assert.throws(() => resolve({ kind: 'job', id: 'fenfa' }), /home\.map\.job\.fenfa/);
});

test('product pictograms: every catalogue product, one viewBox, every point inside it', () => {
  const sizes = new Set<string>();
  for (const p of catProjects) {
    const icon = productIcon(p.id);
    sizes.add(`${icon.width}x${icon.height}`);
    const slab = scene('wide').elements; // the map draws the same solids
    assert.ok(slab.length > 0);
    const boxes = SOLIDS[p.id].boxes.length;
    const extra = (SOLIDS[p.id].links?.length ?? 0) + (SOLIDS[p.id].arrow ? 1 : 0);
    assert.equal(icon.elements.length, 3 + 3 * boxes + extra, `${p.id}: slab, solids, links and arrow`);
    for (const e of icon.elements) {
      assert.equal(e.tag, 'path');
      const nums = (e.tag === 'path' ? e.d.match(/-?[\d.]+/g) ?? [] : []).map(Number);
      for (let i = 0; i < nums.length; i += 2) {
        assert.ok(nums[i] >= 0 && nums[i] <= icon.width, `${p.id}: x ${nums[i]} outside 0..${icon.width}`);
        assert.ok(nums[i + 1] >= 0 && nums[i + 1] <= icon.height, `${p.id}: y ${nums[i + 1]} outside 0..${icon.height}`);
      }
    }
  }
  assert.equal(sizes.size, 1, 'all pictograms share one viewBox');
  assert.throws(() => productIcon('not-a-product'), /no solids/);
});

test('relation chain for the hero card follows the map row and the edge directions', () => {
  const c = relationChain(catProjects, catRelations, catGroupOrder);
  assert.deepEqual(c.members.map((p) => p.id), ['sylvode', 'openprx', 'ramflux']);
  assert.deepEqual(c.links.map((l) => [l.from.id, l.to.id, l.dir]), [
    ['sylvode', 'openprx', 'down'],
    ['openprx', 'ramflux', 'both']
  ]);
  for (const l of c.links) assert.ok(mapCopy.edgeLabel[l.relation.textKey!.split('.').pop()!]);
  const none = relationChain(catProjects, catRelations.map((r) => ({ ...r, public: false })), catGroupOrder);
  assert.deepEqual(none, { members: [], links: [] });
  // Two one-way edges into OpenPRX: the second rail points up.
  const inward = catRelations.map((r) => (r.from === 'openprx' ? { ...r, from: 'ramflux', to: 'openprx', both: false } : r));
  const rc = relationChain(catProjects, inward, catGroupOrder);
  assert.deepEqual(rc.links.map((l) => [l.from.id, l.to.id, l.dir]), [
    ['ramflux', 'openprx', 'down'],
    ['openprx', 'sylvode', 'up']
  ]);
});

test('card spans fill every row of the 12-column grid', () => {
  assert.deepEqual(rowSpans(0), []);
  assert.deepEqual(rowSpans(3), [4, 4, 4]);
  assert.deepEqual(rowSpans(4), [3, 3, 3, 3]);
  assert.deepEqual(rowSpans(5), [4, 4, 4, 6, 6]);
  assert.deepEqual(rowSpans(7), [3, 3, 3, 3, 4, 4, 4]);
  for (let n = 1; n <= 13; n++) {
    const s = rowSpans(n);
    assert.equal(s.length, n);
    let row = 0;
    for (const x of s) {
      row += x;
      assert.ok(row <= 12, `n=${n}: row overflows`);
      if (row === 12) row = 0;
    }
    assert.equal(row, 0, `n=${n}: last row has an empty cell`);
  }
});

test('the catalogue and the dictionary agree: every product has a job label and every public relation its texts', () => {
  for (const p of catProjects) assert.ok(mapCopy.job[p.textKey], `home.map.job.${p.textKey}`);
  for (const r of catRelations.filter((x) => x.public)) {
    const k = r.textKey!.split('.').pop()!;
    assert.ok(mapCopy.edge[k], `home.map.edge.${k}`);
    assert.ok(mapCopy.edgeLabel[k], `home.map.edgeLabel.${k}`);
  }
});

test('repository paths are not drawn in either drawing', () => {
  for (const v of ['wide', 'narrow'] as const) {
    const els = scene(v).elements;
    assert.ok(!els.some((e) => e.cls === 'fm-repo'));
    const texts = generated(v).filter((g) => g.text !== undefined).map((g) => g.text!);
    for (const p of projects) {
      const path = p.repo.replace(/^https:\/\/github\.com\//, '');
      assert.ok(!texts.includes(path), `${v}: ${path} drawn`);
    }
  }
});

// The animated map draws the drawing's own elements; its nodes and edges must
// be exactly the SVG's products and public relations.
test('animated map: same products and public relations as the SVG, no edges among the infrastructure', () => {
  const resolve = textResolver(catProjects, catRelations, mapCopy, 'en');
  const pub = catRelations.filter((r) => r.public);
  for (const v of ['wide', 'narrow'] as const) {
    const s = scene(v);
    const m = flowModel(s, catProjects, catRelations);
    assert.equal(m.width, s.width);
    assert.equal(m.height, s.height);
    const svgNames = s.elements.filter((e) => e.cls === 'fm-name').map((e) => (e.tag === 'text' ? resolve(e.text) : '')).sort();
    const nodeNames = m.nodes.map((n) => catProjects.find((p) => p.id === n.id)!.name).sort();
    assert.deepEqual(nodeNames, svgNames);
    assert.equal(m.nodes.length, catProjects.length);
    assert.deepEqual(
      m.edges.map((e) => `${e.from}>${e.to}:${e.both}`).sort(),
      s.edges.map((e) => `${e.from}>${e.to}:${e.both}`).sort()
    );
    assert.deepEqual(m.edges.map((e) => `${e.from}>${e.to}:${e.both}`).sort(), pub.map((r) => `${r.from}>${r.to}:${r.both}`).sort());
    const infra = new Set(catProjects.filter((p) => p.group === 'infra').map((p) => p.id));
    for (const e of m.edges) assert.ok(!infra.has(e.from) && !infra.has(e.to), `${v}: edge ${e.from} -> ${e.to} touches infrastructure`);
    // Every animated shape is one of the drawing's slab, solid or wire elements, and every such element is animated.
    const animatedCount = m.nodes.reduce((n, x) => n + x.shapes.length, 0) + m.edges.reduce((n, x) => n + x.shapes.length, 0);
    const drawnCount = s.elements.filter((e) => e.tag === 'path' || (e.tag === 'circle' && e.cls !== 'fm-gdot')).length;
    assert.equal(animatedCount, drawnCount);
    // Shapes keep the SVG's coordinates.
    const syl = m.nodes.find((n) => n.id === 'sylvode')!;
    const svgTop = s.elements.find((e) => 'of' in e && e.of === 'sylvode' && e.cls === 'fm-top');
    assert.ok(svgTop && svgTop.tag === 'path');
    assert.deepEqual(syl.shapes.find((x) => x.cls === 'fm-top')!.pts, parsePath(svgTop.d).pts);
    // Packets leave at the source end and stop short of a one-way arrowhead.
    for (const e of m.edges) {
      const wire = e.shapes.find((x) => x.cls === 'fm-wire')!;
      assert.ok(wire.pts.some((p) => p[0] === e.a[0] && p[1] === e.a[1]), 'a is a wire end');
      const from = m.nodes.find((n) => n.id === e.from)!.shapes.find((x) => x.cls === 'fm-top')!.pts;
      const to = m.nodes.find((n) => n.id === e.to)!.shapes.find((x) => x.cls === 'fm-top')!.pts;
      const c = (pts: [number, number][]) => [pts.reduce((a, p) => a + p[0], 0) / 4, pts.reduce((a, p) => a + p[1], 0) / 4];
      const d = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      assert.ok(d(e.a, c(from)) < d(e.a, c(to)), `${v}: packets of ${e.from} -> ${e.to} start at ${e.from}`);
      const wireLen = d(wire.pts[0], wire.pts[1]);
      assert.ok(Math.abs(d(e.a, e.b) - (e.both ? wireLen : wireLen - 10)) < 0.01);
    }
  }
});

test('tour: every product introduced exactly once, flows only along public relations, captions resolve', () => {
  const steps = resolveTour(catProjects, catRelations, tour);
  const introduced = steps.flatMap((s) => s.introduces);
  assert.deepEqual([...introduced].sort(), catProjects.map((p) => p.id).sort());
  assert.equal(new Set(introduced).size, introduced.length);
  const pub = catRelations.filter((r) => r.public);
  const flowing = new Set(steps.flatMap((s) => s.flows));
  assert.deepEqual([...flowing].sort(), pub.map((_, i) => i));
  const infra = new Set(catProjects.filter((p) => p.group === 'infra').map((p) => p.id));
  for (const s of steps) {
    for (const f of s.flows) assert.ok(!infra.has(pub[f].from) && !infra.has(pub[f].to));
    if (s.introduces.some((id) => infra.has(id))) assert.deepEqual(s.flows, []);
  }
  // The story order: Ramflux, Sylvode, OpenPRX (Sylvode -> OpenPRX), the loop, Tensvode, the ground layer.
  assert.deepEqual(steps.map((s) => s.introduces), [['ramflux'], ['sylvode'], ['openprx'], [], ['tensvode'], ['fluxpeer', 'prx-waf', 'prx-sd', 'fenfa']]);
  // Step 4's caption names OpenPRX and Ramflux only, so it emphasises exactly those.
  assert.deepEqual([...steps[3].emphasis].sort(), ['openprx', 'ramflux']);
  assert.deepEqual(
    steps.map((s) => captionText(en, s.caption)),
    [
      en.home.map.tour.ramflux,
      en.home.map.tour.sylvode,
      en.home.map.edge.sylvodeOpenprx,
      en.home.map.edge.openprxRamflux,
      en.home.map.tour.tensvode,
      en.home.map.tour.infra
    ]
  );
});

test('tour validation fails loudly', () => {
  const twice = tour.map((s, i) => (i === 1 ? { ...s, introduces: ['ramflux'] } : s));
  assert.throws(() => resolveTour(catProjects, catRelations, twice), /introduced by steps 1 and 2/);
  const missing = tour.filter((s) => !s.introduces.includes('fluxpeer'));
  assert.throws(() => resolveTour(catProjects, catRelations, missing), /no step introduces "fluxpeer"/);
  const noTv = tour.filter((s) => !s.introduces.includes('tensvode'));
  assert.throws(() => resolveTour(catProjects, catRelations, noTv), /no step introduces "tensvode"/);
  const hidden = tour.map((s) => (s.introduces.includes('fluxpeer') ? { ...s, flows: ['x'] } : s));
  assert.throws(() => resolveTour(catProjects, catRelations, hidden), /not a public relation/);
  // Infrastructure products have no public relation: a flow in their step is refused.
  const extraFlow = tour.map((s) => (s.introduces.includes('fluxpeer') ? { ...s, flows: ['sylvodeOpenprx'] } : s));
  assert.throws(() => resolveTour(catProjects, catRelations, extraFlow), /without a public relation/);
  const noFlow = tour.map((s) => ({ ...s, flows: s.flows.filter((f) => f !== 'openprxRamflux') }));
  assert.throws(() => resolveTour(catProjects, catRelations, noFlow), /never flows/);
  assert.throws(() => captionText(en, 'home.map.tour.nothing'), /missing dictionary key home\.map\.tour\.nothing/);
});

test('animated map helpers: path parsing, triangulation, packet box', () => {
  assert.deepEqual(parsePath('M1 2L3 4L5 6Z'), { pts: [[1, 2], [3, 4], [5, 6]], closed: true });
  assert.deepEqual(parsePath('M257.9 203L522.1 203').closed, false);
  assert.throws(() => parsePath('M0 0C1 1 2 2 3 3'), /unsupported/);
  // Fenfa's accent arrow is concave: its triangles must cover exactly its area.
  const arrow = SOLIDS.fenfa.arrow!;
  const area = (pts: number[][]) => Math.abs(pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0)) / 2;
  const t = triangulate(arrow);
  assert.equal(t.length, (arrow.length - 2) * 3);
  let sum = 0;
  for (let i = 0; i < t.length; i += 3) sum += area([arrow[t[i]], arrow[t[i + 1]], arrow[t[i + 2]]]);
  assert.ok(Math.abs(sum - area(arrow)) < 1e-6);
  const box = isoBox([100, 100], 10, 6);
  assert.deepEqual(box.top.length, 4);
  assert.ok(box.top.every((p) => p[1] < 100), 'the top face lies above the base point');
});

// ---- What the client receives (map-data.ts) -------------------------------

test('catalogue: projects.ts holds only public relations, each with a textKey and no note', () => {
  assert.equal(relations.length, 2);
  for (const r of relations) {
    assert.equal(r.public, true);
    assert.ok(r.textKey);
    assert.ok(!('note' in r), `${r.from} -> ${r.to} carries a note`);
  }
});

// The client modules reach the catalogue only through the data-map attribute:
// no module under src/components/family-map/ imports from src/config/.
test('family map modules import nothing from src/config/', () => {
  const dir = new URL('../../src/components/family-map/', import.meta.url);
  const files = readdirSync(dir).filter((f) => /\.[cm]?[jt]s$/.test(f));
  assert.ok(files.length >= 7, 'the family map modules are found');
  for (const f of files) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    const specs = [...src.matchAll(/\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"`]([^'"`]+)['"`]|\bimport\s*\(\s*['"`]([^'"`]+)['"`]|\bimport\s+['"`]([^'"`]+)['"`]|\brequire\s*\(\s*['"`]([^'"`]+)['"`]/g)].map(
      (m) => m[1] ?? m[2] ?? m[3] ?? m[4]
    );
    for (const s of specs) {
      assert.ok(!/(?:^|\/)config(?:\/|$)/.test(s) && !s.startsWith('@/config'), `${f} imports ${s}`);
      assert.ok(s === 'three' || s.startsWith('./'), `${f} imports ${s}, outside the family map and three`);
    }
    // Dynamic imports must be constant strings, so the check above sees them all.
    assert.ok(!/\bimport\s*\(\s*[^'"`\s]/.test(src), `${f} has a computed dynamic import`);
  }
});

const clientData = () => {
  const steps = resolveTour(catProjects, catRelations, tour);
  return mapData(catProjects, catRelations, catGroupOrder, steps);
};

test('map data: only ids, groups, the public relations reduced to four fields, and the steps', () => {
  const d = clientData();
  assert.deepEqual(Object.keys(d).sort(), ['groups', 'products', 'relations', 'steps']);
  assert.deepEqual(d.groups, ['work', 'infra']);
  assert.deepEqual(
    d.products,
    catProjects.map((p) => ({ id: p.id, group: p.group }))
  );
  assert.deepEqual(d.relations, [
    { from: 'sylvode', to: 'openprx', both: false, textKey: 'sylvodeOpenprx' },
    { from: 'openprx', to: 'ramflux', both: true, textKey: 'openprxRamflux' }
  ]);
  for (const s of d.steps) assert.deepEqual(Object.keys(s).sort(), ['emphasis', 'flows']);
  const json = JSON.stringify(d);
  for (const bad of ['note', 'public', 'license', 'github', 'http', ...nonPublic.map((r) => r.note)]) {
    assert.ok(!json.includes(bad), `client data contains "${bad}"`);
  }
});

test('map data: the client\'s scene and model equal the SVG\'s (eight products, two public relations)', () => {
  const d = parseMapData(JSON.stringify(clientData()));
  const rels = drawnRelations(d);
  for (const v of ['wide', 'narrow'] as const) {
    const svg = scene(v);
    const client = buildScene(v, d.products, rels, d.groups, () => 2);
    const fromSvg = flowModel(svg, catProjects, catRelations);
    const fromClient = flowModel(client, d.products, rels);
    assert.equal(fromClient.nodes.length, catProjects.length);
    assert.equal(fromClient.edges.length, 2);
    assert.deepEqual(fromClient.nodes.map((n) => n.id), fromSvg.nodes.map((n) => n.id));
    assert.deepEqual(
      fromClient.edges.map((e) => `${e.from}>${e.to}:${e.both}`),
      svg.edges.map((e) => `${e.from}>${e.to}:${e.both}`)
    );
    assert.equal(client.width, svg.width);
    assert.equal(client.height, svg.height);
    // Same shapes and packet paths: the slabs, solids and wires are the drawing's.
    assert.deepEqual(fromClient.nodes.map((n) => n.shapes), fromSvg.nodes.map((n) => n.shapes));
    assert.deepEqual(fromClient.edges.map((e) => [e.shapes, e.a, e.b]), fromSvg.edges.map((e) => [e.shapes, e.a, e.b]));
  }
  assert.deepEqual(d.steps, resolveTour(catProjects, catRelations, tour).map((s) => ({ emphasis: s.emphasis, flows: s.flows })));
});

test('map data: parsing fails closed on anything unexpected', () => {
  const good = clientData();
  const bad = (mutate: (d: any) => void) => {
    const d = structuredClone(good) as any;
    mutate(d);
    return JSON.stringify(d);
  };
  assert.throws(() => parseMapData(undefined), /no map data/);
  assert.throws(() => parseMapData(''), /no map data/);
  assert.throws(() => parseMapData('not json'));
  assert.throws(() => parseMapData(bad((d) => (d.extra = 1))), /shape/);
  assert.throws(() => parseMapData(bad((d) => (d.relations[0].note = 'x'))), /relations/);
  assert.throws(() => parseMapData(bad((d) => (d.relations[0].public = false))), /relations/);
  assert.throws(() => parseMapData(bad((d) => (d.products[0].name = 'x'))), /products/);
  assert.throws(() => parseMapData(bad((d) => (d.steps[2].flows = [9]))), /steps/);
  assert.throws(() => parseMapData(bad((d) => (d.groups = [1]))), /groups/);
  assert.deepEqual(parseMapData(JSON.stringify(good)), good);
});

test('mapData drops non-public relations even when handed them', () => {
  const d = mapData(catProjects, [...nonPublic, ...relations], catGroupOrder, []);
  assert.equal(d.relations.length, 2);
  assert.ok(!JSON.stringify(d).includes('note'));
});

test('animated map timing: manual steps rest after two trips; the frame cap sleeps off the display clock', () => {
  assert.equal(MANUAL_TRIPS, 2);
  assert.equal(manualRestAfter([]), 0);
  assert.equal(manualRestAfter([1.5, 2.5]), 5);
  // Right after a frame it sleeps most of the 30 fps slot; once due it asks for a frame at once.
  assert.ok(Math.abs(wakeDelay(1000, 1000) - (FRAME_MS - WAKE_EARLY_MS)) < 1e-9);
  assert.ok(wakeDelay(1000, 1004) > 0 && wakeDelay(1000, 1004) < FRAME_MS - WAKE_EARLY_MS);
  assert.equal(wakeDelay(1000, 1000 + FRAME_MS), 0);
  // The margin is shorter than a 60 Hz frame, so the first frame after the timer is
  // the due one (no extra wake at 60 Hz), and long enough to absorb a late timer.
  assert.ok(WAKE_EARLY_MS > 0 && WAKE_EARLY_MS < 1000 / 60);
});

test('tour: a step\'s emphasis is exactly what its caption names', () => {
  const steps = resolveTour(catProjects, catRelations, tour);
  const pub = catRelations.filter((r) => r.public);
  steps.forEach((s, i) => {
    const want = new Set([...s.introduces, ...s.flows.flatMap((f) => [pub[f].from, pub[f].to])]);
    assert.deepEqual(new Set(s.emphasis), want, `step ${i + 1}`);
    // A step that introduces nothing tells one relation: its caption is that relation's sentence.
    if (!s.introduces.length) {
      assert.equal(s.flows.length, 1, `step ${i + 1} shows exactly one relation`);
      assert.equal(s.caption, `home.map.edge.${pub[s.flows[0]].textKey}`);
    }
  });
  // The client receives the same emphasis and flows as the page renders captions for.
  const d = parseMapData(JSON.stringify(mapData(catProjects, catRelations, catGroupOrder, steps)));
  assert.deepEqual(d.steps, steps.map((s) => ({ emphasis: s.emphasis, flows: s.flows })));
});

test('emphasis outline: inset polygon lies the given distance inside every edge', () => {
  const sq: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
  for (const poly of [sq, [...sq].reverse()]) {
    const ins = insetPolygon(poly, 1.5);
    const xs = ins.map((p) => p[0]).sort((a, b) => a - b);
    assert.deepEqual([xs[0], xs[3]].map((x) => Math.round(x * 1e6) / 1e6), [1.5, 8.5]);
  }
  // An isometric slab top from the real drawing.
  const m = flowModel(scene('wide'), catProjects, catRelations);
  const top = m.nodes[0].shapes.find((x) => x.cls === 'fm-top')!.pts;
  const ins = insetPolygon(top, 1.5);
  const distToLine = (p: number[], a: number[], b: number[]) =>
    Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
  ins.forEach((p, i) => {
    const a = top[i];
    const b = top[(i + 1) % top.length];
    assert.ok(Math.abs(distToLine(p, a, b) - 1.5) < 1e-6, 'on the inset line of its edge');
  });
});

test('packets of a relation the step leaves fade out over FADE_S', () => {
  assert.equal(fadeFactor(5, undefined), 1);
  assert.equal(fadeFactor(5, 5), 1);
  assert.ok(Math.abs(fadeFactor(5 + FADE_S / 2, 5) - 0.5) < 1e-9);
  assert.equal(fadeFactor(5 + FADE_S, 5), 0);
  assert.equal(fadeFactor(9, 5), 0);
  assert.equal(FADE_S, 0.2);
});

test('visibility gate: 60% of the figure, or of the viewport when the figure is taller', () => {
  assert.equal(VIEW_SHARE, 0.6);
  // A short figure (400 px) in a 760 px viewport: 240 px must show.
  assert.equal(inView(239, 400, 760), false);
  assert.equal(inView(240, 400, 760), true);
  // The figure's first 70 px in view (measured at 1440 x 900): held.
  assert.equal(inView(70, 640, 835), false);
  // A tall narrow drawing (1300 px) on a phone (742 px below the header): 445 px must show.
  assert.equal(inView(440, 1300, 742), false);
  assert.equal(inView(446, 1300, 742), true);
  assert.equal(inView(742, 1300, 742), true);
  assert.equal(inView(0, 400, 760), false);
  assert.equal(inView(100, 0, 760), false);
  // The observer fires at least every 5% of the figure.
  assert.equal(VIEW_THRESHOLDS.length, 21);
  assert.ok(VIEW_THRESHOLDS.includes(0.6) || VIEW_THRESHOLDS.some((t) => Math.abs(t - 0.6) < 1e-9));
});

test('caption bar step counter', () => {
  assert.equal(stepLabel(0, 5), '01 / 05');
  assert.equal(stepLabel(2, 5), '03 / 05');
  assert.equal(stepLabel(4, 5), '05 / 05');
});
