// The animated family map (home page), loaded on demand by flow-boot.ts.
//
// It draws the same drawing as the SVG (geometry.ts, through flow.ts) with
// three.js into a canvas under the SVG, whose geometry is then hidden while
// its texts stay on top as the label layer. Colours are the computed fills
// and strokes of the SVG's own classes, so light and dark follow the site's
// tokens. What moves: small packets along the public relations a tour step
// names, and the products the step is about: a soft tint and a 2 px accent
// outline on their slabs. Packets of a relation the next step does not name
// fade out at the step change. Nothing else.
//
// A caption bar inside the figure shows the current step and caption next
// to the drawing, with the pause/play control (sticky under the header at
// every width); while the step list beside it is fully in view, the bar
// leaves the caption to the list. Where the bar replaces the list on screen,
// keyboard focus opens the list until the list and map leave the screen or
// Escape is pressed. The tour advances on its own (the
// progress line of the current caption is a CSS animation; its end moves to
// the next step) until the visitor chooses a step or pauses; it rests after
// two rounds. A step the visitor chose keeps its highlight; it stops sending
// packets after two trips (flow.ts). It holds while the pointer or focus is
// on the map or the captions, and runs only while enough of the figure is in
// view (flow.ts inView) and the tab is visible.
//
// Its data is only what it draws (map-data.ts), read from the figure's
// `data-map` attribute; this module imports no catalogue.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { buildScene, type MapRelation, type Variant } from './geometry.ts';
import {
  FRAME_MS,
  fadeFactor,
  flowModel,
  insetPolygon,
  inView,
  isoBox,
  manualRestAfter,
  stepLabel,
  triangulate,
  VIEW_THRESHOLDS,
  wakeDelay,
  type FlowEdge,
  type FlowModel,
  type Pt,
  type Shape
} from './flow.ts';
import { drawnRelations, parseMapData, type MapData, type MapStep } from './map-data.ts';
import { shownVariant, type TourButtons } from './flow-boot.ts';

const TINT_S = 0.6;
const ROUNDS = 2;
/** Packet speed in slab edges per second, and the share of a trip between two packets. */
const SPEED = 0.45;
const SPACING = 0.6;
const SLAB_FACES = new Set(['fm-top', 'fm-side-a', 'fm-side-b']);
/** The emphasis outline: a band of this width, this far inside the slab top's edges (viewBox units, about CSS px). */
const OUTLINE_W = 2;
const OUTLINE_INSET = 1.5;

type Mode = 'auto' | 'manual' | 'paused';

interface Paint {
  fill: Color | null;
  stroke: Color | null;
  width: number;
}

/** A run of vertices painted with one colour. */
interface Run {
  start: number;
  count: number;
  cls: string;
  part: 'fill' | 'stroke';
  node?: string;
}

interface Packet {
  edge: FlowEdge;
  reverse: boolean;
  t0: number;
  dur: number;
  /** Clock at which it started fading out (its relation left the step). */
  fade?: number;
}

/** Collects triangles in painter order with one colour run per shape part. */
class Builder {
  pos: number[] = [];
  runs: Run[] = [];

  private begin(cls: string, part: Run['part'], node?: string) {
    this.runs.push({ start: this.pos.length / 3, count: 0, cls, part, node });
  }
  private end() {
    const r = this.runs[this.runs.length - 1];
    r.count = this.pos.length / 3 - r.start;
    if (!r.count) this.runs.pop();
  }
  private v(p: Pt) {
    this.pos.push(p[0], -p[1], 0);
  }
  fill(pts: Pt[]) {
    const t = triangulate(pts);
    for (const i of t) this.v(pts[i]);
  }
  disc(c: Pt, r: number) {
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      this.v(c);
      this.v([c[0] + Math.cos(a0) * r, c[1] + Math.sin(a0) * r]);
      this.v([c[0] + Math.cos(a1) * r, c[1] + Math.sin(a1) * r]);
    }
  }
  /** A stroke of width `w` centred on the segments; closed outlines get square caps so corners close. */
  stroke(pts: Pt[], closed: boolean, w: number) {
    const n = closed ? pts.length : pts.length - 1;
    const h = w / 2;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (!len) continue;
      const ux = (q[0] - p[0]) / len;
      const uy = (q[1] - p[1]) / len;
      const cap = closed ? h : 0;
      const a: Pt = [p[0] - ux * cap, p[1] - uy * cap];
      const b: Pt = [q[0] + ux * cap, q[1] + uy * cap];
      const nx = -uy * h;
      const ny = ux * h;
      const c1: Pt = [a[0] + nx, a[1] + ny];
      const c2: Pt = [b[0] + nx, b[1] + ny];
      const c3: Pt = [b[0] - nx, b[1] - ny];
      const c4: Pt = [a[0] - nx, a[1] - ny];
      this.v(c1), this.v(c2), this.v(c3), this.v(c1), this.v(c3), this.v(c4);
    }
  }
  /** The emphasis outline of a slab top, painted like the top until the product is emphasised. */
  outline(top: Pt[], node: string) {
    this.begin('fm-hl', 'stroke', node);
    this.stroke(insetPolygon(top, OUTLINE_INSET), true, OUTLINE_W);
    this.end();
  }
  shape(s: Shape, paint: Paint, node?: string) {
    if (s.kind === 'circle') {
      if (paint.fill) {
        this.begin(s.cls, 'fill', node);
        this.disc(s.pts[0], s.r ?? 0);
        this.end();
      }
      return;
    }
    if (s.kind === 'poly' && paint.fill) {
      this.begin(s.cls, 'fill', node);
      this.fill(s.pts);
      this.end();
    }
    if (paint.stroke && paint.width > 0) {
      this.begin(s.cls, 'stroke', node);
      this.stroke(s.pts, s.kind === 'poly', paint.width);
      this.end();
    }
  }
}

function colourOf(css: string): Color | null {
  if (!css || css === 'none' || /^rgba\(.*,\s*0\)$/.test(css) || css === 'transparent') return null;
  return new Color().setStyle(css);
}

export class FlowMap {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(0, 1, 0, -1, -1, 1);
  private readonly material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, depthTest: false, depthWrite: false });
  private readonly data: MapData;
  private readonly relations: MapRelation[];
  private readonly steps: MapStep[];
  private model!: FlowModel;
  private variant!: Variant;
  private svg!: SVGSVGElement;
  private paints = new Map<string, Paint>();
  private accent = new Color();
  private accentSoft = new Color();
  private staticMesh: Mesh | null = null;
  private runs: Run[] = [];
  private packetMesh: Mesh | null = null;
  private packetCap = 0;

  private step = 0;
  private mode: Mode = 'auto';
  private rounds = 0;
  private holds = new Set<string>();
  private onScreen = false;
  private tint = new Map<string, number>();
  private packets: Packet[] = [];
  private nextSpawn = new Map<number, number>();
  private reverseNext = new Map<number, boolean>();
  private clock = 0;
  private stepStart = 0;
  private raf = 0;
  private timer = 0;
  private lastFrame = 0;
  private dead = false;

  private toggle: HTMLButtonElement | null = null;
  private toggleText: HTMLElement | null = null;
  private bar: HTMLElement | null = null;
  private barNum: HTMLElement | null = null;
  private barCap: HTMLElement | null = null;
  private barLine: HTMLElement | null = null;
  private live: HTMLElement | null = null;
  private readonly cleanups: (() => void)[] = [];

  constructor(
    private readonly fig: HTMLElement,
    private readonly stage: HTMLElement,
    private readonly list: HTMLOListElement,
    private readonly tb: TourButtons,
    private readonly canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    private readonly onEnd: (fellBackToText: boolean) => void
  ) {
    this.data = parseMapData(fig.dataset.map);
    this.relations = drawnRelations(this.data);
    this.steps = this.data.steps;
    if (this.steps.length !== list.children.length) throw new Error('family tour: captions and steps differ');
    this.renderer = new WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.sortObjects = false;
    try {
      stage.prepend(canvas);
      this.build();
      this.listen();
      this.setStep(0, false);
      this.render();
      // The first frame is drawn: let the canvas replace the SVG's geometry.
      fig.classList.add('is-live');
      this.upgradeList();
      this.kick();
    } catch (e) {
      this.destroy(false);
      throw e;
    }
  }

  // ---- scene -------------------------------------------------------------

  private build() {
    const v = shownVariant(this.stage);
    if (!v) throw new Error('family flow: no drawing shown');
    this.variant = v;
    this.svg = this.stage.querySelector<SVGSVGElement>(`.fm-${v}`)!;
    const { products, groups } = this.data;
    const scene = buildScene(v, products, this.relations, groups, () => 2);
    this.model = flowModel(scene, products, this.relations);
    this.readPaints();
    const b = new Builder();
    for (const n of this.model.nodes) {
      for (const s of n.shapes) {
        b.shape(s, this.paint(s.cls), n.id);
        if (s.cls === 'fm-top' && s.kind === 'poly') b.outline(s.pts, n.id);
      }
    }
    for (const e of this.model.edges) for (const s of e.shapes) b.shape(s, this.paint(s.cls));
    this.runs = b.runs;
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(b.pos.length), 3));
    this.staticMesh = new Mesh(geo, this.material);
    this.staticMesh.frustumCulled = false;
    this.scene.add(this.staticMesh);
    // Packets: three faces of two triangles each; room for a few per relation.
    this.packetCap = Math.max(1, this.model.edges.length) * 6;
    const pg = new BufferGeometry();
    pg.setAttribute('position', new BufferAttribute(new Float32Array(this.packetCap * 18 * 3), 3));
    pg.setAttribute('color', new BufferAttribute(new Float32Array(this.packetCap * 18 * 3), 3));
    pg.setDrawRange(0, 0);
    this.packetMesh = new Mesh(pg, this.material);
    this.packetMesh.frustumCulled = false;
    this.scene.add(this.packetMesh);
    this.camera.left = 0;
    this.camera.right = this.model.width;
    this.camera.top = 0;
    this.camera.bottom = -this.model.height;
    this.camera.updateProjectionMatrix();
    this.resize();
    this.recolour();
  }

  private teardownScene() {
    for (const m of [this.staticMesh, this.packetMesh]) {
      if (!m) continue;
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.staticMesh = this.packetMesh = null;
    this.packets = [];
  }

  private paint(cls: string): Paint {
    return this.paints.get(cls) ?? { fill: null, stroke: null, width: 0 };
  }

  /** Reads every class's computed paint from the SVG on the page. */
  private readPaints() {
    this.paints.clear();
    const classes = new Set<string>();
    for (const n of this.model.nodes) for (const s of n.shapes) classes.add(s.cls);
    for (const e of this.model.edges) for (const s of e.shapes) classes.add(s.cls);
    for (const cls of classes) {
      const el = this.svg.querySelector(`.${cls}`);
      if (!el) continue;
      const cs = getComputedStyle(el);
      this.paints.set(cls, { fill: colourOf(cs.fill), stroke: colourOf(cs.stroke), width: parseFloat(cs.strokeWidth) || 0 });
    }
    const accent = this.paint('fm-wire').stroke ?? this.paint('fm-dot').fill;
    if (!accent) throw new Error('family flow: no accent colour');
    this.accent.copy(accent);
    const soft = getComputedStyle(this.fig).getPropertyValue('--sv-accent-soft').trim();
    this.accentSoft.copy(soft ? new Color().setStyle(soft) : accent);
  }

  private recolour() {
    if (!this.staticMesh) return;
    const attr = this.staticMesh.geometry.getAttribute('color') as BufferAttribute;
    const arr = attr.array as Float32Array;
    const c = new Color();
    const top = this.paint('fm-top').fill;
    for (const r of this.runs) {
      if (r.cls === 'fm-hl') {
        // Same as the top face at rest; the accent when emphasised.
        if (!top) continue;
        const k = this.tint.get(r.node ?? '') ?? 0;
        c.copy(top).lerp(this.accentSoft, k).lerp(this.accent, k);
        for (let i = r.start; i < r.start + r.count; i++) c.toArray(arr, i * 3);
        continue;
      }
      const p = this.paint(r.cls);
      const base = r.part === 'fill' ? p.fill : p.stroke;
      if (!base) continue;
      c.copy(base);
      const k = r.node ? this.tint.get(r.node) ?? 0 : 0;
      if (k > 0 && SLAB_FACES.has(r.cls)) {
        if (r.part === 'fill' && r.cls === 'fm-top') c.lerp(this.accentSoft, k);
        if (r.part === 'stroke') c.lerp(this.accent, r.cls === 'fm-top' ? k : 0.4 * k);
      }
      for (let i = r.start; i < r.start + r.count; i++) c.toArray(arr, i * 3);
    }
    attr.needsUpdate = true;
  }

  private resize() {
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // false: three.js leaves the canvas's style alone; CSS sizes it.
    this.renderer.setSize(w, h, false);
  }

  private render() {
    if (!this.dead) this.renderer.render(this.scene, this.camera);
  }

  // ---- motion ------------------------------------------------------------

  private canRun() {
    return !this.dead && this.onScreen && document.visibilityState === 'visible';
  }

  private kick() {
    if (this.raf || this.timer || !this.canRun()) return;
    this.lastFrame = performance.now() - FRAME_MS;
    this.raf = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number) => {
    this.raf = 0;
    if (!this.canRun()) return;
    if (now - this.lastFrame < FRAME_MS - 1) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    const dt = Math.min(now - this.lastFrame, 100) / 1000;
    this.lastFrame = now;
    let busy = this.stepTint(dt);
    if (this.mode !== 'paused') {
      this.clock += dt;
      busy = this.stepPackets() || busy;
    }
    this.render();
    if (busy) this.next();
  };

  private next() {
    const wait = wakeDelay(this.lastFrame, performance.now());
    if (!wait) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      if (this.canRun()) this.raf = requestAnimationFrame(this.tick);
    }, wait);
  }

  private stepTint(dt: number): boolean {
    const want = new Set(this.steps[this.step].emphasis);
    let moving = false;
    for (const n of this.model.nodes) {
      const cur = this.tint.get(n.id) ?? 0;
      const target = want.has(n.id) ? 1 : 0;
      if (cur === target) continue;
      const next = target > cur ? Math.min(1, cur + dt / TINT_S) : Math.max(0, cur - dt / TINT_S);
      this.tint.set(n.id, next);
      moving = true;
    }
    if (moving) this.recolour();
    return moving;
  }

  private sizeOf(id: string) {
    return this.model.nodes.find((n) => n.id === id)?.size ?? 100;
  }

  /** Seconds one packet takes along an edge. */
  private tripOf(e: FlowEdge) {
    return Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) / (SPEED * this.sizeOf(e.from));
  }

  /** Advances, spawns and draws the packets; true while any is in flight or may spawn. */
  private stepPackets(): boolean {
    const edges = this.steps[this.step].flows.flatMap((idx) => this.model.edges.filter((x) => x.index === idx));
    const resting = this.mode === 'manual' && this.clock - this.stepStart >= manualRestAfter(edges.map((e) => this.tripOf(e)));
    const active = resting ? [] : edges.map((e) => e.index);
    for (const e of resting ? [] : edges) {
      const idx = e.index;
      const dur = this.tripOf(e);
      const due = this.nextSpawn.get(idx) ?? this.clock;
      if (this.clock >= due && this.packets.length < this.packetCap) {
        const reverse = e.both && (this.reverseNext.get(idx) ?? false);
        this.reverseNext.set(idx, !reverse);
        this.packets.push({ edge: e, reverse, t0: this.clock, dur });
        this.nextSpawn.set(idx, this.clock + dur * SPACING);
      }
    }
    for (const idx of [...this.nextSpawn.keys()]) if (!active.includes(idx)) this.nextSpawn.delete(idx);
    this.packets = this.packets.filter((p) => this.clock - p.t0 < p.dur && fadeFactor(this.clock, p.fade) > 0);
    this.drawPackets();
    return this.packets.length > 0 || active.length > 0;
  }

  private drawPackets() {
    const mesh = this.packetMesh;
    if (!mesh) return;
    const pos = mesh.geometry.getAttribute('position') as BufferAttribute;
    const col = mesh.geometry.getAttribute('color') as BufferAttribute;
    const P = pos.array as Float32Array;
    const C = col.array as Float32Array;
    const top = this.accent;
    const sideA = this.accent.clone().multiplyScalar(0.62);
    const sideB = this.accent.clone().multiplyScalar(0.8);
    let v = 0;
    const put = (pts: Pt[], c: Color) => {
      for (const i of [0, 1, 2, 0, 2, 3]) {
        P[v * 3] = pts[i][0];
        P[v * 3 + 1] = -pts[i][1];
        P[v * 3 + 2] = 0;
        c.toArray(C, v * 3);
        v++;
      }
    };
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    for (const p of this.packets) {
      const u = (this.clock - p.t0) / p.dur;
      const [from, to] = p.reverse ? [p.edge.b, p.edge.a] : [p.edge.a, p.edge.b];
      const at: Pt = [from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u];
      const k = smooth(0, 0.12, u) * (1 - smooth(0.88, 1, u)) * fadeFactor(this.clock, p.fade);
      if (k <= 0.01) continue;
      const s = this.sizeOf(p.edge.from);
      const box = isoBox(at, 0.075 * s * k, 0.05 * s * k);
      put(box.sideA, sideA);
      put(box.sideB, sideB);
      put(box.top, top);
    }
    mesh.geometry.setDrawRange(0, v);
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  // ---- tour --------------------------------------------------------------

  private setStep(i: number, byVisitor: boolean) {
    this.step = i;
    this.stepStart = this.clock;
    // Packets of relations this step does not name fade out now (at once while paused).
    const keep = new Set(this.steps[i].flows);
    for (const p of this.packets) if (!keep.has(p.edge.index) && p.fade === undefined) p.fade = this.clock;
    if (this.mode === 'paused' && this.packets.some((p) => p.fade !== undefined)) {
      this.packets = this.packets.filter((p) => p.fade === undefined);
      this.drawPackets();
      this.render();
    }
    this.tb.buttons.forEach((b, j) => {
      if (j === i) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    });
    [...this.list.children].forEach((li, j) => li.classList.toggle('is-on', j === i));
    const caption = this.list.children[i].textContent?.trim() ?? '';
    if (byVisitor && this.live) this.live.textContent = caption;
    if (this.barNum && this.barCap && this.barLine) {
      this.barNum.textContent = stepLabel(i, this.steps.length);
      this.barCap.textContent = caption;
      // A fresh element restarts the progress line's animation.
      const line = document.createElement('span');
      line.className = 'ft-p';
      this.barLine.replaceWith(line);
      this.barLine = line;
    }
    this.kick();
  }

  private setMode(m: Mode) {
    this.mode = m;
    for (const el of [this.list, this.fig]) {
      el.classList.toggle('is-auto', m === 'auto');
      // Paused: the progress line keeps its length instead of reading as done.
      el.classList.toggle('is-frozen', m === 'paused');
    }
    if (this.toggle && this.toggleText) {
      const d = this.list.dataset;
      const paused = m === 'paused';
      this.toggle.setAttribute('aria-label', (paused ? d.play : d.pause) ?? '');
      this.toggleText.textContent = (paused ? d.playShort : d.pauseShort) ?? '';
      this.toggle.classList.toggle('is-paused', paused);
    }
    this.kick();
  }

  private hold(reason: string, on: boolean) {
    if (on) this.holds.add(reason);
    else this.holds.delete(reason);
    for (const el of [this.list, this.fig]) el.classList.toggle('is-held', this.holds.size > 0);
  }

  private upgradeList() {
    this.list.classList.add('is-live');
    this.tb.onPick = (i) => {
      if (this.mode === 'auto') this.setMode('manual');
      this.setStep(i, true);
    };
    this.live = document.createElement('p');
    this.live.className = 'fm-vh';
    this.live.setAttribute('aria-live', 'polite');
    this.list.after(this.live);
    // The caption bar: step counter and caption beside the drawing (hidden
    // from assistive technology, which has the list and the live region),
    // and the pause/play control with a visible label.
    const el = (tag: string, cls: string) => {
      const e = document.createElement(tag);
      e.className = cls;
      return e;
    };
    this.bar = el('div', 'ft-bar');
    const text = el('p', 'ft-bt');
    text.setAttribute('aria-hidden', 'true');
    this.barNum = el('span', 'ft-n');
    this.barCap = el('span', 'ft-bc');
    text.append(this.barNum, this.barCap);
    this.barLine = el('span', 'ft-p');
    const t = el('button', 'ft-t') as HTMLButtonElement;
    t.type = 'button';
    this.toggleText = el('span', 'ft-tl');
    t.append(this.toggleText);
    t.addEventListener('click', () => {
      if (this.mode === 'paused') {
        this.rounds = 0;
        this.setMode('auto');
      } else this.setMode('paused');
    });
    this.toggle = t;
    this.bar.append(text, t, this.barLine);
    this.fig.prepend(this.bar);
    const pending = this.tb.pending;
    this.tb.pending = null;
    if (pending !== null) {
      this.setMode('manual');
      this.setStep(pending, true);
    } else {
      this.setStep(this.step, false);
      this.setMode('auto');
    }
  }

  private downgradeList() {
    this.tb.remove();
    this.live?.remove();
    this.bar?.remove();
    this.live = this.toggle = this.toggleText = this.bar = this.barNum = this.barCap = this.barLine = null;
    this.list.classList.remove('is-live', 'is-auto', 'is-held', 'is-frozen', 'is-open');
    this.fig.classList.remove('is-auto', 'is-held', 'is-frozen');
    for (const li of this.list.children) li.classList.remove('is-on');
  }

  // ---- events ------------------------------------------------------------

  private on<T extends EventTarget>(t: T, type: string, fn: (e: Event) => void) {
    t.addEventListener(type, fn);
    this.cleanups.push(() => t.removeEventListener(type, fn));
  }

  private listen() {
    // The current caption's progress line ends: the next step.
    this.on(this.list, 'animationend', (e) => {
      if (this.mode !== 'auto' || e.target !== this.list.children[this.step]) return;
      let next = this.step + 1;
      if (next >= this.steps.length) {
        next = 0;
        if (++this.rounds >= ROUNDS) {
          this.setStep(0, false);
          this.setMode('paused');
          return;
        }
      }
      this.setStep(next, false);
    });
    for (const el of [this.fig, this.list]) {
      this.on(el, 'pointerenter', (e) => {
        if ((e as PointerEvent).pointerType === 'mouse') this.hold(`hover-${el === this.fig ? 'f' : 'l'}`, true);
      });
      this.on(el, 'pointerleave', () => this.hold(`hover-${el === this.fig ? 'f' : 'l'}`, false));
    }
    this.on(this.list, 'focusin', (e) => {
      this.hold('focus', true);
      // Keyboard focus opens the list where the bar stands in for it; it does
      // not close on blur, so a click on the bar's control lands where it was.
      if ((e.target as Element).matches(':focus-visible')) this.list.classList.add('is-open');
    });
    for (const el of [this.list, this.fig]) {
      this.on(el, 'keydown', (e) => {
        if ((e as KeyboardEvent).key !== 'Escape' || !this.list.classList.contains('is-open')) return;
        this.list.classList.remove('is-open');
        this.toggle?.focus();
      });
    }
    this.on(this.list, 'focusout', (e) => {
      if (!this.list.contains((e as FocusEvent).relatedTarget as Node | null)) this.hold('focus', false);
    });
    // Runs only while enough of the figure is in view below the sticky header.
    const header = document.querySelector<HTMLElement>('.bar');
    const top = header && getComputedStyle(header).position === 'sticky' ? Math.round(header.offsetHeight) : 0;
    const io = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        const viewport = e.rootBounds?.height ?? window.innerHeight - top;
        this.onScreen = inView(e.isIntersecting ? e.intersectionRect.height : 0, e.boundingClientRect.height, viewport);
        this.hold('offscreen', !this.onScreen);
        this.kick();
      },
      { threshold: VIEW_THRESHOLDS, rootMargin: `-${top}px 0px 0px 0px` }
    );
    this.hold('offscreen', true);
    io.observe(this.fig);
    this.cleanups.push(() => io.disconnect());
    // The step list and the map against the screen: the list closes once
    // neither is on it, and the bar drops its duplicate caption while the
    // whole list is in view.
    const seen = new Map<Element, IntersectionObserverEntry>();
    const io2 = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target, e);
        const l = seen.get(this.list);
        const f = seen.get(this.fig);
        this.bar?.classList.toggle('is-quiet', !!l?.isIntersecting && l.intersectionRatio > 0.99);
        if (!l?.isIntersecting && !f?.isIntersecting) this.list.classList.remove('is-open');
      },
      { threshold: [0, 0.995, 1], rootMargin: `-${top}px 0px 0px 0px` }
    );
    io2.observe(this.list);
    io2.observe(this.fig);
    this.cleanups.push(() => io2.disconnect());
    this.on(document, 'visibilitychange', () => {
      this.hold('hidden', document.visibilityState !== 'visible');
      this.kick();
    });
    // A failure in a callback leaves the static drawing, never a blank map.
    const ro = new ResizeObserver(() => {
      try {
        const v = shownVariant(this.stage);
        if (!v) return this.destroy(true);
        if (v !== this.variant) {
          this.teardownScene();
          this.build();
        } else this.resize();
        this.render();
        this.kick();
      } catch {
        this.destroy(false);
      }
    });
    ro.observe(this.stage);
    this.cleanups.push(() => ro.disconnect());
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    this.on(reduce, 'change', () => {
      if (reduce.matches) this.destroy(false);
    });
    const dark = matchMedia('(prefers-color-scheme: dark)');
    this.on(dark, 'change', () => {
      try {
        this.readPaints();
        this.recolour();
        this.render();
      } catch {
        this.destroy(false);
      }
    });
    this.on(this.canvas, 'webglcontextlost', () => this.destroy(false));
  }

  /** Back to the static drawing and the plain caption list. */
  destroy(fellBackToText: boolean) {
    if (this.dead) return;
    this.dead = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.timer) clearTimeout(this.timer);
    this.raf = this.timer = 0;
    for (const c of this.cleanups.splice(0)) c();
    this.fig.classList.remove('is-live');
    this.downgradeList();
    this.teardownScene();
    this.material.dispose();
    this.renderer.dispose();
    this.canvas.remove();
    this.onEnd(fellBackToText);
  }
}
