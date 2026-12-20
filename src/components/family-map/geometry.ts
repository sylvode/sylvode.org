// Geometry of the family map. Pure functions, no
// copy: the component resolves every visible string from the dictionary.
//
// Projection: 30-degree isometric. A slab is a w x w x h box whose world
// origin (0, 0, 0) is drawn at (cx, oy); screen x = cx + (x - y) cos 30,
// screen y = oy + (x + y) / 2 - z. Solids are given in units of a 150-wide
// slab and scale with the slab (factor w / 150); their z starts at the slab top.

export type Variant = 'wide' | 'narrow';

/** The fields of a catalogue entry (src/config/projects.ts) the map reads. */
export interface MapProject {
  id: string;
  name: string;
  group: string;
  textKey: string;
}

/** The fields of a product the geometry reads: all the animated map receives. */
export type MapNode = Pick<MapProject, 'id' | 'group'>;

/** A catalogue relation. Only `public` relations are drawn. */
export interface MapRelation {
  from: string;
  to: string;
  both: boolean;
  public: boolean;
  textKey?: string;
}

/**
 * A drawn element. `of` names the product whose slab or solid it belongs to,
 * `edge` the public relation (index into the public relations) whose wire,
 * dot or arrow it is; the animated scene (flow.ts) groups elements by them.
 */
export type El =
  | { tag: 'path'; cls: string; d: string; of?: string; edge?: number }
  | { tag: 'circle'; cls: string; cx: number; cy: number; r: number; of?: string; edge?: number }
  | { tag: 'rect'; cls: string; x: number; y: number; width: number; height: number; rx: number }
  | { tag: 'text'; cls: string; x: number; y: number; text: TextRef };

/** What a text element shows; resolved to a string by the component. */
export type TextRef =
  | { kind: 'group'; group: string }
  | { kind: 'name' | 'job'; id: string }
  | { kind: 'edge'; edge: number; line: number };

export interface DrawnEdge {
  from: string;
  to: string;
  both: boolean;
  /** Index into the public relations, in catalogue order. */
  index: number;
}

export interface Scene {
  variant: Variant;
  width: number;
  height: number;
  elements: El[];
  edges: DrawnEdge[];
}

const COS30 = Math.cos(Math.PI / 6);

/** One decimal, no trailing ".0", no negative zero: the drawings' number format. */
export function fmt(n: number): string {
  const r = Math.round(n * 10) / 10;
  return String(r === 0 ? 0 : r);
}

// Box and polygon solids on a 150-unit slab, listed in painter order.
type Box = [x: number, y: number, w: number, d: number, h: number, z: number];
interface Solids {
  boxes: Box[];
  /** Segments between box centres, drawn on the slab top before the boxes. */
  links?: [number, number][];
  /** A flat accent polygon on the slab top, drawn after the boxes. */
  arrow?: [number, number][];
}

// Product solids, keyed by catalogue id.
export const SOLIDS: Record<string, Solids> = {
  sylvode: { boxes: [[26, 26, 24, 96, 8, 0], [60, 26, 24, 70, 8, 0], [94, 26, 24, 44, 8, 0]] },
  ramflux: { boxes: [[30, 66, 62, 46, 10, 0], [70, 26, 54, 40, 10, 16]] },
  openprx: { boxes: [[40, 40, 70, 70, 18, 0], [52, 52, 22, 22, 18, 18], [82, 82, 22, 22, 18, 18]] },
  tensvode: { boxes: [[29, 29, 40, 40, 16, 0], [81, 29, 40, 40, 16, 0], [29, 81, 40, 40, 16, 0], [81, 81, 40, 40, 16, 0]] },
  fluxpeer: {
    boxes: [[26, 30, 20, 20, 16, 0], [102, 46, 20, 20, 16, 0], [50, 102, 20, 20, 16, 0]],
    links: [[0, 1], [1, 2], [2, 0]]
  },
  'prx-waf': { boxes: [[40, 30, 50, 50, 18, 0], [108, 18, 12, 116, 30, 0]] },
  'prx-sd': {
    boxes: [
      [22, 22, 106, 9, 14, 0], // back wall
      [22, 31, 9, 97, 14, 0], // left wall
      [56, 56, 38, 38, 26, 0], // host
      [119, 31, 9, 97, 14, 0], // right wall
      [31, 119, 88, 9, 14, 0] // front wall
    ]
  },
  fenfa: {
    boxes: [[30, 46, 44, 44, 34, 0]],
    arrow: [[84, 62], [118, 62], [118, 52], [140, 68], [118, 84], [118, 74], [84, 74]]
  }
};

// Row metrics per variant and group, taken from family-map.svg and
// family-map-narrow.svg. `w`/`h`: slab size; `pitch`: distance between slab
// centres (wide: horizontal, narrow: vertical).
interface Row {
  w: number;
  h: number;
  pitch: number;
}
interface VariantSpec {
  width: number;
  zoneX: number;
  zoneW: number;
  zoneGap: number; // between two zones
  bottomPad: number; // below the last zone
  rows: Record<string, Row & { head: number; tail: number }>;
}

// head: zone top to the first slab's back corner; tail: last slab's back
// corner to the zone bottom.
const SPEC: Record<Variant, VariantSpec> = {
  wide: {
    width: 1192,
    zoneX: 20,
    zoneW: 1160,
    zoneGap: 24,
    bottomPad: 12,
    rows: {
      work: { w: 108, h: 22, pitch: 310, head: 128, tail: 160 },
      infra: { w: 100, h: 22, pitch: 270, head: 128, tail: 152 }
    }
  },
  narrow: {
    width: 346,
    zoneX: 6,
    zoneW: 328,
    zoneGap: 24,
    bottomPad: 12,
    rows: {
      work: { w: 80, h: 18, pitch: 170, head: 66, tail: 124 },
      infra: { w: 70, h: 14, pitch: 130, head: 62, tail: 106 }
    }
  }
};

const NARROW_CX = 82;
const NARROW_LABEL_X = 166;
/** Wide: the name's baseline this far above the slab's back corner. */
const LABEL_WIDE_ABOVE = 46;
/** Narrow: the name's baseline this far below the slab's top-face centre. */
const LABEL_NARROW_BELOW_MID = 5;

/** The dictionary key of a relation: the last segment of its textKey. */
export function relationKey(r: MapRelation): string {
  const key = r.textKey?.split('.').pop();
  if (!key) throw new Error(`family map: public relation ${r.from} -> ${r.to} has no textKey`);
  return key;
}

/** Split a label into two lines at the word break that keeps the longer line shortest. */
export function splitLabel(label: string): string[] {
  const words = label.trim().split(/\s+/);
  if (words.length < 2) return [label.trim()];
  let best = 1;
  let bestLen = Infinity;
  for (let i = 1; i < words.length; i++) {
    const len = Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length);
    if (len < bestLen) {
      bestLen = len;
      best = i;
    }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/**
 * Order a group's members for drawing. Members joined by public relations
 * form a chain so every edge spans one gap; the chain starts at an end that
 * is the source of a one-way edge (arrows point forward), otherwise at the
 * end that comes first in the catalogue. Unconnected members follow in
 * catalogue order. Throws when the public relations do not form chains,
 * because such an edge could not be drawn in a row.
 */
export function rowOrder<P extends MapNode>(members: P[], rels: MapRelation[]): P[] {
  const ids = members.map((m) => m.id);
  const adj = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const r of rels) {
    adj.get(r.from)!.push(r.to);
    adj.get(r.to)!.push(r.from);
  }
  for (const [id, n] of adj) {
    if (n.length > 2) throw new Error(`family map: ${id} has more than two public relations; a row cannot draw them`);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  const isOneWaySource = (id: string) => rels.some((r) => !r.both && r.from === id);
  for (const id of ids) {
    if (seen.has(id)) continue;
    // Collect the component.
    const comp: string[] = [];
    const stack = [id];
    while (stack.length) {
      const c = stack.pop()!;
      if (seen.has(c)) continue;
      seen.add(c);
      comp.push(c);
      stack.push(...adj.get(c)!);
    }
    if (comp.length === 1) continue; // unconnected; placed after the chains
    const ends = ids.filter((m) => comp.includes(m) && adj.get(m)!.length === 1);
    if (ends.length !== 2) throw new Error(`family map: public relations among ${comp.join(', ')} form a cycle`);
    let cur = ends.find(isOneWaySource) ?? ends[0];
    let prev: string | undefined;
    while (cur) {
      out.push(cur);
      const next = adj.get(cur)!.find((n) => n !== prev);
      prev = cur;
      cur = next!;
      if (cur && out.includes(cur)) break;
    }
  }
  for (const id of ids) if (!out.includes(id)) out.push(id);
  return out.map((id) => members.find((m) => m.id === id)!);
}

/** The public relations, validated against the catalogue. */
export function publicRelations(projects: MapNode[], relations: MapRelation[]): MapRelation[] {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const pub = relations.filter((r) => r.public);
  for (const r of pub) {
    const a = byId.get(r.from);
    const b = byId.get(r.to);
    if (!a || !b) throw new Error(`family map: public relation ${r.from} -> ${r.to} names a project not in the catalogue`);
    if (a.group !== b.group) throw new Error(`family map: public relation ${r.from} -> ${r.to} crosses groups`);
    relationKey(r);
  }
  return pub;
}

/**
 * One product's slab and solids in painter order: a w x w x h slab whose
 * world origin is drawn at (cx, oy), carrying the product's solids scaled
 * by w / 150.
 */
export function slabElements(id: string, w: number, h: number, cx: number, oy: number): El[] {
  const sol = SOLIDS[id];
  if (!sol) throw new Error(`family map: no solids defined for "${id}" (add them to SOLIDS)`);
  const s = w / 150;
  const pt = (x: number, y: number, z: number) => `${fmt(cx + (x - y) * COS30)} ${fmt(oy + (x + y) / 2 - z)}`;
  const poly = (pts: string[]) => `M${pts.join('L')}Z`;
  const box = (x: number, y: number, bw: number, d: number, bh: number, z0: number, prefix: string): El[] => {
    const z1 = z0 + bh;
    return [
      { tag: 'path', cls: `${prefix}side-a`, d: poly([pt(x, y + d, z0), pt(x + bw, y + d, z0), pt(x + bw, y + d, z1), pt(x, y + d, z1)]) },
      { tag: 'path', cls: `${prefix}side-b`, d: poly([pt(x + bw, y, z0), pt(x + bw, y + d, z0), pt(x + bw, y + d, z1), pt(x + bw, y, z1)]) },
      { tag: 'path', cls: `${prefix}top`, d: poly([pt(x, y, z1), pt(x + bw, y, z1), pt(x + bw, y + d, z1), pt(x, y + d, z1)]) }
    ];
  };
  const els: El[] = [...box(0, 0, w, w, h, 0, 'fm-')];
  for (const [a, b] of sol.links ?? []) {
    const c = (i: number) => {
      const [x, y, bw, d] = sol.boxes[i];
      return pt((x + bw / 2) * s, (y + d / 2) * s, h);
    };
    els.push({ tag: 'path', cls: 'fm-link', d: `M${c(a)}L${c(b)}` });
  }
  for (const [x, y, bw, d, bh, z] of sol.boxes) {
    els.push(...box(x * s, y * s, bw * s, d * s, bh * s, h + z * s, 'fm-d'));
  }
  if (sol.arrow) {
    els.push({ tag: 'path', cls: 'fm-darrow', d: poly(sol.arrow.map(([x, y]) => pt(x * s, y * s, h))) });
  }
  return els;
}

/**
 * A product's slab and solids alone, as drawn in the map, for use as the
 * product's pictogram (hero board, relation card, home cards). Every product
 * uses the same slab size and the same viewBox, so the pictograms line up
 * and keep one scale; the viewBox is the union of all products' bounds.
 */
export const ICON_SLAB = { w: 100, h: 16 };
export function productIcon(id: string): { width: number; height: number; elements: El[] } {
  const { w, h } = ICON_SLAB;
  const halfW = w * COS30;
  // Tallest solid stack over the slab top, across every product, in slab units.
  const rise = Math.max(...Object.values(SOLIDS).flatMap((s) => s.boxes.map((b) => b[4] + b[5]))) * (w / 150);
  const pad = 1;
  const top = h + rise + pad;
  const width = Math.ceil(2 * halfW + 2 * pad);
  const height = Math.ceil(top + w + pad);
  return { width, height, elements: slabElements(id, w, h, width / 2, top) };
}

export function buildScene(
  variant: Variant,
  projects: MapNode[],
  relations: MapRelation[],
  groupOrder: readonly string[],
  edgeLines: (relationIndex: number) => number
): Scene {
  const spec = SPEC[variant];
  const pub = publicRelations(projects, relations);
  const els: El[] = [];
  const edges: DrawnEdge[] = [];
  const groups = groupOrder.filter((g) => projects.some((p) => p.group === g));
  for (const p of projects) {
    if (!groups.includes(p.group)) throw new Error(`family map: ${p.id} is in group "${p.group}", which is not in groupOrder`);
    if (!SOLIDS[p.id]) throw new Error(`family map: no solids defined for "${p.id}" (add them to SOLIDS)`);
  }

  let zoneTop = 0;
  for (const g of groups) {
    const row = spec.rows[g];
    if (!row) throw new Error(`family map: no row metrics for group "${g}"`);
    const members = projects.filter((p) => p.group === g);
    const groupRels = pub.filter((r) => members.some((m) => m.id === r.from));
    const order = rowOrder(members, groupRels);
    const n = order.length;

    // Zone height: wide rows are horizontal (fixed height); narrow rows stack.
    const firstBack = zoneTop + row.head;
    const lastBack = variant === 'wide' ? firstBack : firstBack + (n - 1) * row.pitch;
    const zoneBottom = lastBack + row.tail;

    // Dashed zone, inset by half a pixel so its 1 px stroke is not clipped
    // at the top of the drawing and sits on the pixel grid at scale 1.
    els.push({
      tag: 'rect',
      cls: 'fm-zone',
      x: spec.zoneX + 0.5,
      y: zoneTop + 0.5,
      width: spec.zoneW - 1,
      height: zoneBottom - zoneTop - 1,
      rx: 16
    });
    els.push({ tag: 'circle', cls: 'fm-gdot', cx: spec.zoneX + 24, cy: zoneTop + 27, r: 3 });
    els.push({ tag: 'text', cls: 'fm-group', x: spec.zoneX + 36, y: zoneTop + 31, text: { kind: 'group', group: g } });

    const halfW = row.w * COS30;
    // Wide: centre the row on the zone, shrinking the pitch if it would not fit.
    const zoneMid = spec.zoneX + spec.zoneW / 2;
    const maxPitch = n > 1 ? (spec.zoneW - 2 * 24 - 2 * halfW) / (n - 1) : row.pitch;
    const pitch = variant === 'wide' ? Math.min(row.pitch, maxPitch) : row.pitch;

    const pos = order.map((p, i) => {
      const cx = variant === 'wide' ? zoneMid + (i - (n - 1) / 2) * pitch : NARROW_CX;
      const back = variant === 'wide' ? firstBack : firstBack + i * row.pitch;
      return { p, cx, back, oy: back + row.h, mid: back + row.w / 2 };
    });

    const labels: El[] = [];
    for (const { p, cx, back, oy, mid } of pos) {
      els.push(...slabElements(p.id, row.w, row.h, cx, oy).map((e) => ({ ...e, of: p.id })));

      // Labels (name and job): wide above the back corner, centred; narrow
      // beside the slab. The repository path is not drawn: the cards and the
      // Projects page show it.
      const lx = variant === 'wide' ? cx : NARROW_LABEL_X;
      const ly = variant === 'wide' ? back - LABEL_WIDE_ABOVE : mid + LABEL_NARROW_BELOW_MID;
      labels.push({ tag: 'text', cls: 'fm-name', x: lx, y: ly, text: { kind: 'name', id: p.id } });
      labels.push({ tag: 'text', cls: 'fm-job', x: lx, y: ly + 18, text: { kind: 'job', id: p.id } });
    }

    // Wires between neighbours, after every slab and solid of the row.
    const edgeLabels: El[] = [];
    for (const r of groupRels) {
      const ia = order.findIndex((m) => m.id === r.from);
      const ib = order.findIndex((m) => m.id === r.to);
      if (Math.abs(ia - ib) !== 1) throw new Error(`family map: ${r.from} and ${r.to} are not neighbours in the row`);
      const index = pub.indexOf(r);
      edges.push({ from: r.from, to: r.to, both: r.both, index });
      const [first, second] = ia < ib ? [pos[ia], pos[ib]] : [pos[ib], pos[ia]];
      const dir = ia < ib ? 1 : -1; // +1: arrow at the second end
      const lines = edgeLines(index);
      if (variant === 'wide') {
        const y = first.mid;
        const x1 = first.cx + 0.6 * halfW;
        const x2 = second.cx - 0.6 * halfW;
        els.push({ tag: 'path', cls: 'fm-wire', d: `M${fmt(x1)} ${fmt(y)}L${fmt(x2)} ${fmt(y)}`, edge: index });
        if (r.both) {
          els.push({ tag: 'circle', cls: 'fm-dot', cx: x1, cy: y, r: 4.5, edge: index });
          els.push({ tag: 'circle', cls: 'fm-dot', cx: x2, cy: y, r: 4.5, edge: index });
        } else {
          const [sx, tx, k] = dir === 1 ? [x1, x2, 1] : [x2, x1, -1];
          els.push({ tag: 'circle', cls: 'fm-dot', cx: sx, cy: y, r: 4.5, edge: index });
          els.push({ tag: 'path', cls: 'fm-arrow', d: `M${fmt(tx + k)} ${fmt(y)}L${fmt(tx - 9 * k)} ${fmt(y + 5)}L${fmt(tx - 9 * k)} ${fmt(y - 5)}Z`, edge: index });
        }
        const lxm = (first.cx + second.cx) / 2;
        for (let l = 0; l < lines; l++) {
          edgeLabels.push({ tag: 'text', cls: 'fm-edge', x: lxm, y: y + 28 + 16 * l, text: { kind: 'edge', edge: index, line: l } });
        }
      } else {
        const x = NARROW_CX;
        const firstBottom = first.back + row.w + row.h;
        const y1 = firstBottom + 6;
        const y2 = second.back - 10;
        els.push({ tag: 'path', cls: 'fm-wire', d: `M${fmt(x)} ${fmt(y1)}L${fmt(x)} ${fmt(y2)}`, edge: index });
        if (r.both) {
          els.push({ tag: 'circle', cls: 'fm-dot', cx: x, cy: y1, r: 4.5, edge: index });
          els.push({ tag: 'circle', cls: 'fm-dot', cx: x, cy: y2, r: 4.5, edge: index });
        } else {
          const [sy, ty, k] = dir === 1 ? [y1, y2, 1] : [y2, y1, -1];
          els.push({ tag: 'circle', cls: 'fm-dot', cx: x, cy: sy, r: 4.5, edge: index });
          els.push({ tag: 'path', cls: 'fm-arrow', d: `M${fmt(x)} ${fmt(ty + k)}L${fmt(x - 5)} ${fmt(ty - 9 * k)}L${fmt(x + 5)} ${fmt(ty - 9 * k)}Z`, edge: index });
        }
        const gapMid = (firstBottom + second.back) / 2;
        for (let l = 0; l < lines; l++) {
          edgeLabels.push({ tag: 'text', cls: 'fm-edge', x: NARROW_LABEL_X, y: gapMid + 15 * l, text: { kind: 'edge', edge: index, line: l } });
        }
      }
    }
    els.push(...edgeLabels, ...labels);
    zoneTop = zoneBottom + spec.zoneGap;
  }

  return { variant, width: spec.width, height: zoneTop - spec.zoneGap + spec.bottomPad, elements: els, edges };
}

/** One rail of a relation chain: which way it runs, read from the upper member down. */
export interface ChainLink {
  from: MapProject;
  to: MapProject;
  relation: MapRelation;
  dir: 'down' | 'up' | 'both';
}

/**
 * The first group's public relations as one chain, in the order the map draws
 * the row (the hero's relation card). Members without a public relation are
 * left out. Returns no links when no group has a public relation.
 */
export function relationChain(
  projects: MapProject[],
  relations: MapRelation[],
  groupOrder: readonly string[]
): { members: MapProject[]; links: ChainLink[] } {
  const pub = publicRelations(projects, relations);
  for (const g of groupOrder) {
    const members = projects.filter((p) => p.group === g);
    const rels = pub.filter((r) => members.some((m) => m.id === r.from));
    if (!rels.length) continue;
    const chain = rowOrder(members, rels).filter((p) => rels.some((r) => r.from === p.id || r.to === p.id));
    const links = chain.slice(1).map((to, i): ChainLink => {
      const from = chain[i];
      const relation = rels.find((r) => (r.from === from.id && r.to === to.id) || (r.from === to.id && r.to === from.id));
      if (!relation) throw new Error(`family map: ${from.id} and ${to.id} are neighbours without a relation`);
      return { from, to, relation, dir: relation.both ? 'both' : relation.from === from.id ? 'down' : 'up' };
    });
    return { members: chain, links };
  }
  return { members: [], links: [] };
}

/**
 * Column spans (of 12) for `n` cards in rows of at most four, as even as the
 * count allows, so no row leaves an empty cell: 3 -> [4,4,4], 5 -> [4,4,4,6,6],
 * 7 -> [3,3,3,3,4,4,4].
 */
export function rowSpans(n: number): number[] {
  if (n <= 0) return [];
  const rows = Math.ceil(n / 4);
  const base = Math.floor(n / rows);
  const extra = n % rows;
  return Array.from({ length: rows }, (_, r) => (r < extra ? base + 1 : base)).flatMap((c) => Array<number>(c).fill(12 / c));
}
