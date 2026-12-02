import type { APIRoute } from 'astro';
import { entity, filled } from '../../config/entity';

// Emits /.well-known/security.txt only when the security contact is set.
// It never falls back to the general contact address.
const contact = filled(entity.securityEmail) ? entity.securityEmail : null;

export function getStaticPaths() {
  return contact ? [{ params: { name: 'security' } }] : [];
}

export const GET: APIRoute = () => {
  // RFC 9116 recommends an Expires less than a year ahead: build time plus
  // 180 days, so a deployment at least every six months keeps it current.
  const expires = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000);
  const body = [
    `Contact: mailto:${contact}`,
    `Expires: ${expires.toISOString()}`,
    'Preferred-Languages: en',
    `Canonical: ${entity.website}/.well-known/security.txt`,
    `Policy: ${entity.website}/about/#security`,
    ''
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
