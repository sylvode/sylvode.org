// Resolves every visible string of the family map from the dictionary slice
// `home.map` and the catalogue.
import { publicRelations, relationKey, splitLabel, type MapProject, type MapRelation, type TextRef } from './geometry.ts';

/** The shape of `home.map` in the dictionary that the map reads. */
export interface FamilyMapCopy {
  textAlternative: string;
  groupWork: string;
  groupInfra: string;
  /** Keyed by the catalogue textKey, e.g. `prxWaf`. */
  job: Record<string, string>;
  /** Edge sentences for the text form, keyed by the relation key, e.g. `sylvodeOpenprx`. */
  edge: Record<string, string>;
  /** Short edge labels drawn under the wires, same keys as `edge`. */
  edgeLabel: Record<string, string>;
}

function need(value: string | undefined, key: string): string {
  if (value === undefined || value.trim() === '') throw new Error(`family map: missing dictionary key home.map.${key}`);
  return value;
}

export function groupTitle(copy: FamilyMapCopy, group: string): string {
  if (group === 'work') return need(copy.groupWork, 'groupWork');
  if (group === 'infra') return need(copy.groupInfra, 'groupInfra');
  throw new Error(`family map: no dictionary key for group "${group}"`);
}

export function jobOf(copy: FamilyMapCopy, p: MapProject): string {
  return need(copy.job[p.textKey], `job.${p.textKey}`);
}

export function edgeSentence(copy: FamilyMapCopy, r: MapRelation): string {
  const k = relationKey(r);
  return need(copy.edge[k], `edge.${k}`);
}

export function edgeLabelLines(copy: FamilyMapCopy, r: MapRelation): string[] {
  const k = relationKey(r);
  return splitLabel(need(copy.edgeLabel[k], `edgeLabel.${k}`));
}

// Scripts whose capitals are not used for emphasis: Georgian Mkhedruli has a
// capital form (Mtavruli) in Unicode, but setting a caption in it is not
// Georgian usage, so those captions keep their letters.
const NO_CAPS = /^ka\b/i;

/** Returns the text of a drawing's text element. Group captions are set in capitals where the script uses them. */
export function textResolver(projects: MapProject[], relations: MapRelation[], copy: FamilyMapCopy, locale: string) {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const pub = publicRelations(projects, relations);
  return (ref: TextRef): string => {
    switch (ref.kind) {
      case 'group':
        return NO_CAPS.test(locale) ? groupTitle(copy, ref.group) : groupTitle(copy, ref.group).toLocaleUpperCase(locale);
      case 'name':
        return byId.get(ref.id)!.name;
      case 'job':
        return jobOf(copy, byId.get(ref.id)!);
      case 'edge':
        return edgeLabelLines(copy, pub[ref.edge])[ref.line];
    }
  };
}
