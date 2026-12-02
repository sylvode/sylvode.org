// The animated family map's model: the drawing's own elements (geometry.ts
// buildScene), grouped into the products (nodes) and public relations (edges)
// they belong to, as plain polygons in viewBox units. Pure functions and no
// colours: flow-scene.ts paints each shape with the computed fill and stroke
// of the same class in the page's SVG, so the canvas is the same drawing.
// Zones, group captions and every text stay in the SVG, which lies over the
// canvas as the label layer.
import { publicRelations, type El, type MapNode, type MapRelation, type Scene, type Variant } from './geometry.ts';

export type Pt = [number, number];

/** `poly`: closed polygon; `line`: open polyline; `circle`: centre `pts[0]`, radius `r`. */
export interface Shape {
  cls: string;
  kind: 'poly' | 'line' | 'circle';
  pts: Pt[];
  r?: number;
}

export interface FlowNode {
  id: string;
  group: string;
  /** Slab edge length in world units (the scale of the product's row). */
  size: number;
  /** In painter order: slab faces, links, solids, accent arrow. */
  shapes: Shape[];
}

export interface FlowEdge {
  /** Index into the public relations, in catalogue order. */
  index: number;
  from: string;
  to: string;
  both: boolean;
  /** Wire, dots and arrowhead, in painter order. */
  shapes: Shape[];
  /** Where information leaves (the `from` end of the wire)... */
  a: Pt;
  /** ...and where it arrives: the other end, short of the arrowhead on a one-way relation. */
  b: Pt;
}

export interface FlowModel {
  variant: Variant;
  width: number;
  height: number;
  nodes: FlowNode[];
  edges: FlowEdge[];
}

const ARROW_LENGTH = 10;

/** Parses the drawings' path data: absolute M and L commands, optional Z. */
export function parsePath(d: string): { pts: Pt[]; closed: boolean } {
  const closed = /Z\s*$/i.test(d);
  const pts: Pt[] = [];
  for (const m of d.matchAll(/[ML]\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/gi)) pts.push([Number(m[1]), Number(m[2])]);
  if (!pts.length || /[^MLZ\d\s.,-]/i.test(d)) throw new Error(`family flow: unsupported path data "${d}"`);
  return { pts, closed };
}

function shapeOf(e: El): Shape {
  if (e.tag === 'circle') return { cls: e.cls, kind: 'circle', pts: [[e.cx, e.cy]], r: e.r };
  if (e.tag !== 'path') throw new Error(`family flow: a ${e.tag} element cannot belong to a product or relation`);
  const { pts, closed } = parsePath(e.d);
  return { cls: e.cls, kind: closed ? 'poly' : 'line', pts };
}

const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const centroid = (pts: Pt[]): Pt => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

/** Builds the animated map's model from a drawing built by buildScene. */
export function flowModel(scene: Scene, projects: MapNode[], relations: MapRelation[]): FlowModel {
  const pub = publicRelations(projects, relations);
  const nodes: FlowNode[] = [];
  for (const p of projects) {
    const shapes = scene.elements.filter((e) => 'of' in e && e.of === p.id).map(shapeOf);
    if (!shapes.length) continue;
    const top = shapes.find((s) => s.cls === 'fm-top');
    if (!top) throw new Error(`family flow: ${p.id} has no slab top`);
    const xs = top.pts.map((q) => q[0]);
    const size = (Math.max(...xs) - Math.min(...xs)) / (2 * Math.cos(Math.PI / 6));
    nodes.push({ id: p.id, group: p.group, size, shapes });
  }
  const centreOf = (id: string) => centroid(nodes.find((n) => n.id === id)!.shapes.find((s) => s.cls === 'fm-top')!.pts);
  const edges: FlowEdge[] = scene.edges.map((de) => {
    const r = pub[de.index];
    const shapes = scene.elements.filter((e) => 'edge' in e && e.edge === de.index).map(shapeOf);
    const wire = shapes.find((s) => s.cls === 'fm-wire');
    if (!wire || wire.pts.length !== 2) throw new Error(`family flow: relation ${r.from} -> ${r.to} has no straight wire`);
    const src = centreOf(r.from);
    const [a, b] = dist(wire.pts[0], src) <= dist(wire.pts[1], src) ? wire.pts : [wire.pts[1], wire.pts[0]];
    const len = dist(a, b);
    const cut = r.both ? 0 : ARROW_LENGTH / len;
    const end: Pt = [b[0] - (b[0] - a[0]) * cut, b[1] - (b[1] - a[1]) * cut];
    return { index: de.index, from: r.from, to: r.to, both: r.both, shapes, a: [a[0], a[1]], b: end };
  });
  return { variant: scene.variant, width: scene.width, height: scene.height, nodes, edges };
}

/** Triangulates a simple polygon (ear clipping); returns index triples. */
export function triangulate(pts: Pt[]): number[] {
  const n = pts.length;
  if (n < 3) return [];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % n];
    area += x1 * y2 - x2 * y1;
  }
  const sign = area >= 0 ? 1 : -1;
  const idx = pts.map((_, i) => i);
  const out: number[] = [];
  const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p: Pt, a: Pt, b: Pt, c: Pt) =>
    sign * cross(a, b, p) > 0 && sign * cross(b, c, p) > 0 && sign * cross(c, a, p) > 0;
  let guard = n * n;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length];
      const ib = idx[i];
      const ic = idx[(i + 1) % idx.length];
      const [a, b, c] = [pts[ia], pts[ib], pts[ic]];
      if (sign * cross(a, b, c) <= 0) continue; // reflex or degenerate
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inside(pts[j], a, b, c))) continue;
      out.push(ia, ib, ic);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

/**
 * A small box of edge `a` and height `h` standing on the point `p` of the top
 * plane, in the drawing's projection: side facing +y, side facing +x, top.
 */
export function isoBox(p: Pt, a: number, h: number): { sideA: Pt[]; sideB: Pt[]; top: Pt[] } {
  const c = Math.cos(Math.PI / 6);
  const v = (x: number, y: number, z: number): Pt => [p[0] + (x - y) * c, p[1] + (x + y) / 2 - z];
  const s = a / 2;
  return {
    sideA: [v(-s, s, 0), v(s, s, 0), v(s, s, h), v(-s, s, h)],
    sideB: [v(s, -s, 0), v(s, s, 0), v(s, s, h), v(s, -s, h)],
    top: [v(-s, -s, h), v(s, -s, h), v(s, s, h), v(-s, s, h)]
  };
}

/** The animated map draws at most 30 frames a second. */
export const FRAME_MS = 1000 / 30;

/**
 * Between frames the loop sleeps on a timer until this long before the next
 * 30 fps slot and then waits for the display's frame, so a high-refresh
 * screen wakes it about once or twice per drawn frame, not at display rate.
 * The margin keeps a late timer from skipping a 60 Hz frame.
 */
export const WAKE_EARLY_MS = 10;

/** Milliseconds to sleep before asking for the next display frame (0: ask now). */
export function wakeDelay(lastFrame: number, now: number): number {
  return Math.max(0, lastFrame + FRAME_MS - WAKE_EARLY_MS - now);
}

/** In a step the visitor chose, packets are sent for this many trips; the highlight stays. */
export const MANUAL_TRIPS = 2;

/**
 * Seconds after a visitor chooses a step at which it stops sending packets
 * (those in flight still arrive): MANUAL_TRIPS trips of its longest relation.
 * 0 for a step without flows.
 */
export function manualRestAfter(tripSeconds: readonly number[]): number {
  return MANUAL_TRIPS * Math.max(0, ...tripSeconds);
}

/**
 * The polygon whose edges lie `d` inside those of a convex polygon (either
 * winding). The emphasised products' outline is drawn on it, so the band
 * covers the slab's top face only and never its own outline.
 */
export function insetPolygon(pts: Pt[], d: number): Pt[] {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1];
  const s = area >= 0 ? 1 : -1;
  const lines = pts.map((p, i) => {
    const q = pts[(i + 1) % n];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const u: Pt = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    return { p: [p[0] - u[1] * s * d, p[1] + u[0] * s * d] as Pt, u };
  });
  return lines.map((b, i) => {
    const a = lines[(i + n - 1) % n];
    const den = a.u[0] * b.u[1] - a.u[1] * b.u[0];
    if (Math.abs(den) < 1e-9) return b.p;
    const t = ((b.p[0] - a.p[0]) * b.u[1] - (b.p[1] - a.p[1]) * b.u[0]) / den;
    return [a.p[0] + a.u[0] * t, a.p[1] + a.u[1] * t];
  });
}

/** Seconds over which the packets of a relation the new step does not name fade out. */
export const FADE_S = 0.2;

/** Size factor of a packet that started fading at `since` (clock seconds); 1 while not fading. */
export function fadeFactor(clock: number, since: number | undefined): number {
  if (since === undefined) return 1;
  return Math.max(0, 1 - (clock - since) / FADE_S);
}

/** Share of the figure (or of the visible viewport, when the figure is taller) that must be in view. */
export const VIEW_SHARE = 0.6;

/**
 * Whether the tour may run: at least VIEW_SHARE of the figure is in view,
 * or, for a figure taller than the viewport below the sticky header, at
 * least VIEW_SHARE of that viewport is filled by the figure.
 */
export function inView(visible: number, figure: number, viewport: number): boolean {
  if (visible <= 0 || figure <= 0 || viewport <= 0) return false;
  return visible + 0.5 >= VIEW_SHARE * Math.min(figure, viewport);
}

/** Thresholds for the figure's IntersectionObserver: every 5% of its height. */
export const VIEW_THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);

/** The caption bar's step counter, e.g. "03 / 05". */
export function stepLabel(i: number, n: number): string {
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${pad(i + 1)} / ${pad(n)}`;
}
