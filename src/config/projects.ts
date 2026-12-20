// Typed project catalogue. Add a project by appending one entry here and its
// text under "projects.items.<textKey>" ({ role, text }) in src/i18n/en.json.
export type Group = 'work' | 'infra';
export type Tag = 'formerly-openpr';
/** Dictionary keys under projects.license.scope and projects.license.exception. */
export type LicenseScope = 'core' | 'officialClients' | 'coreComponents' | 'guiClients';
export type LicenseException = 'ramfluxAppStore';

/** One licensed part of a project: an SPDX expression (never translated), the part it covers, and an exception. */
export interface LicensePart {
  spdx: string;
  scope?: LicenseScope;
  exception?: LicenseException;
}

export interface Project {
  id: string; // anchor, e.g. 'prx-sd'
  name: string; // display name, not translated
  group: Group;
  license: LicensePart[]; // as stated in the repository, SPDX notation
  repo: string; // https URL
  site?: string;
  docs?: string;
  release?: { tag: string; url: string };
  relatedId?: string; // optional catalogue cross-link, separate from the map's task and message flows
  upstream?: { name: string; url: string }; // set when the project is a fork
  tag?: Tag;
  textKey: string; // key under projects.items in the dictionary
}

export const groupOrder: Group[] = ['work', 'infra'];

const tvRepo = 'https://github.com/sylvode/tensvode';
const tvTag = 'v0.5.0';

export const projects: Project[] = [
  {
    id: 'ramflux',
    name: 'Ramflux',
    group: 'work',
    license: [
      { scope: 'core', spdx: 'BSD-3-Clause' },
      { scope: 'officialClients', spdx: 'AGPL-3.0-or-later', exception: 'ramfluxAppStore' }
    ],
    repo: 'https://github.com/ramfluxhq/ramflux',
    site: 'https://ramflux.org',
    textKey: 'ramflux'
  },
  {
    id: 'sylvode',
    name: 'Sylvode',
    group: 'work',
    license: [{ spdx: 'MIT OR Apache-2.0' }],
    repo: 'https://github.com/openprx/sylvode',
    site: 'https://openprx.dev/sylvode',
    docs: 'https://docs.openprx.dev/en/openpr/',
    tag: 'formerly-openpr',
    textKey: 'sylvode'
  },
  {
    id: 'openprx',
    name: 'OpenPRX',
    group: 'work',
    license: [{ spdx: 'MIT OR Apache-2.0' }],
    repo: 'https://github.com/openprx/prx',
    site: 'https://openprx.dev/prx',
    docs: 'https://docs.openprx.dev/en/prx/',
    upstream: { name: 'ZeroClaw', url: 'https://github.com/zeroclaw-labs/zeroclaw' },
    relatedId: 'tensvode',
    textKey: 'openprx'
  },
  {
    id: 'tensvode',
    name: 'Tensvode',
    group: 'work',
    license: [{ spdx: 'Apache-2.0' }],
    repo: tvRepo,
    docs: `${tvRepo}/blob/${tvTag}/docs/CLI_AND_SERVER.md`,
    release: { tag: tvTag, url: `${tvRepo}/releases/tag/${tvTag}` },
    relatedId: 'openprx',
    textKey: 'tensvode'
  },
  {
    id: 'fluxpeer',
    name: 'Fluxpeer',
    group: 'infra',
    license: [
      { scope: 'coreComponents', spdx: 'BSD-3-Clause' },
      { scope: 'guiClients', spdx: 'AGPL-3.0-or-later' }
    ],
    repo: 'https://github.com/fluxpeer/fluxpeer',
    site: 'https://fluxpeer.org',
    textKey: 'fluxpeer'
  },
  {
    id: 'prx-waf',
    name: 'PRX-WAF',
    group: 'infra',
    license: [{ spdx: 'MIT OR Apache-2.0' }],
    repo: 'https://github.com/openprx/prx-waf',
    site: 'https://openprx.dev/prx-waf',
    textKey: 'prxWaf'
  },
  {
    id: 'prx-sd',
    name: 'PRX-SD',
    group: 'infra',
    license: [{ spdx: 'MIT OR Apache-2.0' }],
    repo: 'https://github.com/openprx/prx-sd',
    site: 'https://openprx.dev/prx-sd',
    docs: 'https://docs.openprx.dev/en/prx-sd/',
    textKey: 'prxSd'
  },
  {
    id: 'fenfa',
    name: 'Fenfa',
    group: 'infra',
    license: [{ spdx: 'MIT' }],
    repo: 'https://github.com/openprx/fenfa',
    site: 'https://openprx.dev/fenfa',
    docs: 'https://docs.openprx.dev/en/fenfa/',
    textKey: 'fenfa'
  }
];

// Relations for the family map: verified, public relations only.
export interface Relation {
  from: string;
  to: string;
  both: boolean;
  public: boolean;
  textKey?: string; // key under home.map.edge
}

export const relations: Relation[] = [
  { from: 'sylvode', to: 'openprx', both: false, public: true, textKey: 'sylvodeOpenprx' },
  { from: 'openprx', to: 'ramflux', both: true, public: true, textKey: 'openprxRamflux' }
];

// The guided tour of the family map (home page), in story order. Each catalogue
// product is introduced by exactly one step; `flows` names the public relations
// (by textKey) along which the animated map shows information moving in that
// step. Products without a public relation never get a flow: the tour shows
// only verified relations. `caption` is a dictionary path.
export interface TourStep {
  introduces: string[];
  flows: string[];
  caption: string;
}

export const tour: TourStep[] = [
  { introduces: ['ramflux'], flows: [], caption: 'home.map.tour.ramflux' },
  { introduces: ['sylvode'], flows: [], caption: 'home.map.tour.sylvode' },
  { introduces: ['openprx'], flows: ['sylvodeOpenprx'], caption: 'home.map.edge.sylvodeOpenprx' },
  { introduces: [], flows: ['openprxRamflux'], caption: 'home.map.edge.openprxRamflux' },
  { introduces: ['tensvode'], flows: [], caption: 'home.map.tour.tensvode' },
  { introduces: ['fluxpeer', 'prx-waf', 'prx-sd', 'fenfa'], flows: [], caption: 'home.map.tour.infra' }
];

// Optional home page sections, switched at build time. The family map
// section (with its module script and the three.js chunk) is off by default,
// and so are the product groups on the home page: the hero's projects panel
// links to the Projects page, which always lists every project.
// scripts/check-dist.mjs reads the same switches.
export const showFamilyMap: boolean = false;
export const showHomeProducts: boolean = false;
