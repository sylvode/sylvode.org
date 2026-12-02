// Single source of truth for legal-entity facts.
// Optional slots: leave as null (or an empty string) to publish nothing.
// Components render a row or link only for a non-empty slot.
export interface Entity {
  legalName: 'Sylvode LLC';
  legalForm: 'Limited Liability Company';
  country: 'Georgia';
  city: 'Tbilisi';
  website: 'https://sylvode.org';
  legalAddress: string | null; // optional
  registrationId: string | null; // optional (Georgian identification code)
  email: string | null; // must end with "@sylvode.org"
  securityEmail: string | null; // must end with "@sylvode.org"
  phone: string | null; // optional, E.164 format
  governingLaw: string | null; // optional, default text used when null
}

export const entity: Entity = {
  legalName: 'Sylvode LLC',
  legalForm: 'Limited Liability Company',
  country: 'Georgia',
  city: 'Tbilisi',
  website: 'https://sylvode.org',
  legalAddress: null,
  registrationId: '406580944',
  email: 'info@sylvode.org',
  securityEmail: 'soc@sylvode.org',
  phone: null,
  governingLaw: null
};

// Date shown on the privacy and terms pages. Update by hand when the text changes.
export const SITE_POLICY_DATE = '2026-12-02';

export const filled = (v: string | null | undefined): v is string =>
  typeof v === 'string' && v.trim().length > 0;
