// The data the animated family map receives, and nothing more: the products'
// ids and groups, the public relations, the group order and the tour steps'
// emphasis and flows. FamilyMap.astro serialises it at build time into the
// figure's `data-map` attribute; flow-scene.ts parses it. The client modules
// import no catalogue, so whatever is not in this object never reaches the
// browser's script.
import { publicRelations, type MapNode, type MapRelation } from './geometry.ts';

/** A public relation as the client receives it. */
export interface MapDataRelation {
  from: string;
  to: string;
  both: boolean;
  textKey: string;
}

/** A tour step as the animated map uses it (tour.ts `TourStep`, without copy). */
export interface MapStep {
  emphasis: string[];
  flows: number[];
}

export interface MapData {
  groups: string[];
  products: MapNode[];
  relations: MapDataRelation[];
  steps: MapStep[];
}

/** Picks the client's data from the catalogue; only public relations, only the fields drawn. */
export function mapData(
  products: readonly MapNode[],
  relations: readonly MapRelation[],
  groups: readonly string[],
  steps: readonly MapStep[]
): MapData {
  const pub = publicRelations([...products], [...relations]);
  return {
    groups: [...groups],
    products: products.map((p) => ({ id: p.id, group: p.group })),
    relations: pub.map((r) => ({ from: r.from, to: r.to, both: r.both, textKey: r.textKey ?? '' })),
    steps: steps.map((s) => ({ emphasis: [...s.emphasis], flows: [...s.flows] }))
  };
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isStrs = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const keysAre = (o: Record<string, unknown>, keys: string[]) =>
  Object.keys(o).length === keys.length && keys.every((k) => k in o);

/** Parses and checks the serialised data; throws on anything unexpected. */
export function parseMapData(json: string | undefined): MapData {
  if (!json) throw new Error('family flow: no map data');
  const d: unknown = JSON.parse(json);
  const fail = (what: string) => {
    throw new Error(`family flow: map data ${what}`);
  };
  if (!isObj(d) || !keysAre(d, ['groups', 'products', 'relations', 'steps'])) return fail('has the wrong shape');
  const { groups, products, relations, steps } = d;
  if (!isStrs(groups)) return fail('groups');
  if (!Array.isArray(products) || !products.every((p) => isObj(p) && keysAre(p, ['id', 'group']) && isStr(p.id) && isStr(p.group))) {
    return fail('products');
  }
  if (
    !Array.isArray(relations) ||
    !relations.every(
      (r) => isObj(r) && keysAre(r, ['from', 'to', 'both', 'textKey']) && isStr(r.from) && isStr(r.to) && typeof r.both === 'boolean' && isStr(r.textKey)
    )
  ) {
    return fail('relations');
  }
  if (
    !Array.isArray(steps) ||
    !steps.every(
      (s) =>
        isObj(s) &&
        keysAre(s, ['emphasis', 'flows']) &&
        isStrs(s.emphasis) &&
        Array.isArray(s.flows) &&
        s.flows.every((f) => Number.isInteger(f) && f >= 0 && f < relations.length)
    )
  ) {
    return fail('steps');
  }
  return d as unknown as MapData;
}

/** The relations in the geometry's form: everything the client receives is public. */
export function drawnRelations(d: MapData): MapRelation[] {
  return d.relations.map((r) => ({ ...r, public: true }));
}
