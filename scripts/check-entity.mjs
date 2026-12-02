// Reports which optional entity slots are empty and validates formats.
// With --strict, exits 1 unless the required slots are set.
import { entity } from '../src/config/entity.ts';

const strict = process.argv.includes('--strict');
const slots = ['legalAddress', 'registrationId', 'email', 'securityEmail', 'phone', 'governingLaw'];
const isSet = (v) => typeof v === 'string' && v.trim().length > 0;

// Required with --strict. The other slots are reported but not required.
const requiredStrict = ['email'];

const errors = [];
const empty = slots.filter((s) => !isSet(entity[s]));
const filledSlots = slots.filter((s) => isSet(entity[s]));

console.log('Entity slots');
for (const s of slots) console.log(`  ${s.padEnd(15)} ${isSet(entity[s]) ? 'set' : 'empty'}`);

for (const s of ['email', 'securityEmail']) {
  const v = entity[s];
  if (isSet(v) && !/^[^\s@]+@sylvode\.org$/i.test(v)) {
    errors.push(`${s} must be an address ending with @sylvode.org (got "${v}")`);
  }
}
if (isSet(entity.phone) && !/^\+[1-9]\d{6,14}$/.test(entity.phone)) {
  errors.push(`phone must be E.164, for example +995... (got "${entity.phone}")`);
}

console.log(`\n${filledSlots.length} set, ${empty.length} empty.`);
for (const e of errors) console.error(`ERROR: ${e}`);

if (strict) {
  const missing = requiredStrict.filter((s) => !isSet(entity[s]));
  for (const s of missing) console.error(`STRICT: required slot "${s}" is empty`);
  if (missing.length || errors.length) process.exit(1);
} else if (errors.length) {
  process.exit(1);
}
