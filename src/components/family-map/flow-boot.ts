// Entry of the animated family map: the only script on the page. It decides
// whether the animation may start and, only then, loads the renderer
// (flow-scene.ts and three.js) as a separate same-origin module. Until the
// first frame is drawn, and whenever anything here declines or fails, the
// visitor keeps the static drawing (or its text form) and the list of tour
// captions; where the tour can run, the captions are step buttons from the
// start, so the keyboard order never changes when the renderer arrives.

/** Which drawing the figure shows now; null for the text form. */
export function shownVariant(stage: HTMLElement): 'wide' | 'narrow' | null {
  for (const v of ['wide', 'narrow'] as const) {
    const svg = stage.querySelector<SVGSVGElement>(`.fm-${v}`);
    if (svg && svg.getBoundingClientRect().width > 0) return v;
  }
  return null;
}

interface SaveDataNavigator extends Navigator {
  connection?: { saveData?: boolean };
}

/** The caption list's step buttons; the animated map takes them over once it runs. */
export interface TourButtons {
  readonly buttons: HTMLButtonElement[];
  /** Set by the animated map; until then a visitor's choice waits in `pending`. */
  onPick: ((i: number) => void) | null;
  pending: number | null;
  /** Back to the plain list. */
  remove(): void;
}

/**
 * Turns every caption into a button. Called on load whenever the tour can
 * run, so the tab order is the same before and after the renderer arrives;
 * only the renderer itself waits until the figure is near.
 */
export function makeButtons(list: HTMLOListElement): TourButtons {
  const buttons: HTMLButtonElement[] = [];
  const tb: TourButtons = {
    buttons,
    onPick: null,
    pending: null,
    remove() {
      for (const b of buttons) {
        b.parentElement?.append(...b.childNodes);
        b.remove();
      }
      buttons.length = 0;
      tb.onPick = null;
    }
  };
  [...list.children].forEach((li, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ft-b';
    b.append(...li.childNodes);
    li.append(b);
    b.addEventListener('click', () => {
      if (tb.onPick) tb.onPick(i);
      else tb.pending = i;
    });
    buttons.push(b);
  });
  return tb;
}

interface Gl {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
}

/** A canvas with a WebGL 2 context on real graphics hardware, or null. */
function webgl(): Gl | null {
  const canvas = document.createElement('canvas');
  canvas.className = 'fm-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  // No software rendering, which would spend the visitor's CPU on decoration.
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: true
  });
  return gl ? { canvas, gl } : null;
}

export function boot(): void {
  const fig = document.querySelector<HTMLElement>('figure.mapfig[data-tour]');
  const stage = fig?.querySelector<HTMLElement>('.fm-stage');
  const list = fig?.dataset.tour ? document.getElementById(fig.dataset.tour) : null;
  if (!fig || !stage || !(list instanceof HTMLOListElement)) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if ((navigator as SaveDataNavigator).connection?.saveData) return;
  if (!('IntersectionObserver' in window) || !('ResizeObserver' in window)) return;
  // The context is made now, so the step buttons exist only where the map can run.
  let ready = webgl();
  if (!ready) return;
  let tb: TourButtons | null = shownVariant(stage) ? makeButtons(list) : null;

  let busy = false;
  // Starts once a drawing (not the text form) is shown; re-armed when the
  // animation ends because the figure fell back to the text form.
  const arm = () => {
    const ro = new ResizeObserver(() => {
      if (busy || !shownVariant(stage)) return;
      busy = true;
      ro.disconnect();
      const g = ready ?? webgl();
      ready = null;
      const buttons = (tb ??= makeButtons(list));
      void start(fig, stage, list, g, buttons, () => {
        tb = null;
        busy = false;
        arm();
      }).then((ok) => {
        if (ok) return;
        buttons.remove();
        tb = null;
        busy = false;
      });
    });
    ro.observe(stage);
  };
  const near = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      near.disconnect();
      arm();
    },
    { rootMargin: '50% 0px' }
  );
  near.observe(fig);
}

async function start(
  fig: HTMLElement,
  stage: HTMLElement,
  list: HTMLOListElement,
  g: Gl | null,
  tb: TourButtons,
  rearm: () => void
): Promise<boolean> {
  if (!g) return false;
  try {
    const { FlowMap } = await import('./flow-scene.ts');
    if (!shownVariant(stage)) return false;
    new FlowMap(fig, stage, list, tb, g.canvas, g.gl, (fellBackToText) => {
      if (fellBackToText) rearm();
    });
    return true;
  } catch {
    g.canvas.remove();
    fig.classList.remove('is-live');
    return false;
  }
}
