// The catalogue's license notation: SPDX expressions only, and every scope
// and exception text present in every dictionary. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projects } from '../../src/config/projects.ts';
import en from '../../src/i18n/en.json' with { type: 'json' };
import zh from '../../src/i18n/zh.json' with { type: 'json' };
import ka from '../../src/i18n/ka.json' with { type: 'json' };

// The identifiers the catalogue uses, from the SPDX license list.
const SPDX_IDS = new Set(['MIT', 'Apache-2.0', 'BSD-3-Clause', 'AGPL-3.0-only', 'AGPL-3.0-or-later']);

test('every license is an SPDX expression of listed identifiers joined by OR or AND', () => {
  for (const p of projects) {
    assert.ok(p.license.length > 0, `${p.id} has a license`);
    for (const part of p.license) {
      const tokens = part.spdx.split(' ');
      tokens.forEach((tok, i) => {
        if (i % 2 === 1) assert.ok(tok === 'OR' || tok === 'AND', `${p.id}: operator "${tok}"`);
        else assert.ok(SPDX_IDS.has(tok), `${p.id}: "${tok}" is not a listed SPDX identifier`);
      });
      assert.equal(tokens.length % 2, 1, `${p.id}: dangling operator in "${part.spdx}"`);
    }
    // A project with several parts names the part each license covers.
    if (p.license.length > 1) assert.ok(p.license.every((x) => x.scope), `${p.id}: every part has a scope`);
  }
});

test('license scopes and exceptions resolve in every dictionary; English and Chinese differ', () => {
  for (const dict of [en, zh, ka]) {
    const L = dict.projects.license;
    for (const p of projects) {
      for (const part of p.license) {
        if (part.scope) assert.ok((L.scope as Record<string, string>)[part.scope]?.trim(), `${part.scope}`);
        if (part.exception) assert.ok((L.exception as Record<string, string>)[part.exception]?.trim(), `${part.exception}`);
      }
    }
  }
  // The Chinese page carries no English license sentence.
  for (const v of [...Object.values(zh.projects.license.scope), ...Object.values(zh.projects.license.exception)]) {
    assert.doesNotMatch(v.replace(/CLI|SDK|Ramflux App Store/g, ''), /[A-Za-z]{3,}/, v);
  }
});
