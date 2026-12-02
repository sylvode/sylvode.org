// The guided tour of the family map: the catalogue's `tour` steps, validated
// against the products and the public relations. Pure functions; the page
// renders the captions, the animated map (flow-scene.ts) reads `emphasis`
// and `flows`.
import { publicRelations, relationKey, type MapProject, type MapRelation } from './geometry.ts';

/** A tour step as written in src/config/projects.ts. */
export interface TourStepSpec {
  introduces: string[];
  flows: string[];
  caption: string;
}

export interface TourStep {
  /** Products this step introduces (catalogue ids). */
  introduces: string[];
  /** Products the animated map emphasises: the introduced ones and both ends of every flow. */
  emphasis: string[];
  /** Public relations (indices into the public relations) along which information moves. */
  flows: number[];
  /** Dictionary path of the caption. */
  caption: string;
}

/**
 * Validates the tour and resolves relation keys to public-relation indices.
 * Throws when a product is introduced twice or never, when a step names an
 * unknown product or a relation that is not public, when a public relation
 * never flows, or when a step that introduces products without public
 * relations shows a flow (the map may show only verified relations).
 */
export function resolveTour(projects: MapProject[], relations: MapRelation[], spec: readonly TourStepSpec[]): TourStep[] {
  const pub = publicRelations(projects, relations);
  const ids = new Set(projects.map((p) => p.id));
  const linked = new Set(pub.flatMap((r) => [r.from, r.to]));
  const seen = new Map<string, number>();
  const steps = spec.map((s, i): TourStep => {
    for (const id of s.introduces) {
      if (!ids.has(id)) throw new Error(`family tour: step ${i + 1} introduces "${id}", which is not in the catalogue`);
      if (seen.has(id)) throw new Error(`family tour: "${id}" is introduced by steps ${seen.get(id)! + 1} and ${i + 1}`);
      seen.set(id, i);
    }
    const flows = s.flows.map((k) => {
      const at = pub.findIndex((r) => relationKey(r) === k);
      if (at < 0) throw new Error(`family tour: step ${i + 1} flows along "${k}", which is not a public relation`);
      return at;
    });
    if (flows.length && s.introduces.some((id) => !linked.has(id))) {
      throw new Error(`family tour: step ${i + 1} shows a flow while introducing a product without a public relation`);
    }
    if (!s.caption.trim()) throw new Error(`family tour: step ${i + 1} has no caption`);
    const emphasis = [...new Set([...s.introduces, ...flows.flatMap((f) => [pub[f].from, pub[f].to])])];
    return { introduces: [...s.introduces], emphasis, flows, caption: s.caption };
  });
  for (const id of ids) if (!seen.has(id)) throw new Error(`family tour: no step introduces "${id}"`);
  pub.forEach((r, i) => {
    if (!steps.some((s) => s.flows.includes(i))) throw new Error(`family tour: public relation ${r.from} -> ${r.to} never flows`);
  });
  return steps;
}

/** Looks up a caption by its dotted dictionary path (array items by index). */
export function captionText(dict: unknown, path: string): string {
  let v: unknown = dict;
  for (const part of path.split('.')) {
    v = v !== null && typeof v === 'object' ? (v as Record<string, unknown>)[part] : undefined;
  }
  if (typeof v !== 'string' || v.trim() === '') throw new Error(`family tour: missing dictionary key ${path}`);
  return v;
}
