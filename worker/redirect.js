// Canonical host and scheme for the site. The redirect target is always built
// from this fixed origin plus the request's path and query, never from
// request headers, so no request can choose where it is sent.
export const CANONICAL_ORIGIN = 'https://sylvode.org';
const WWW_HOST = 'www.sylvode.org';

const REDIRECT_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'public, max-age=3600'
};

// Returns the canonical URL a request must be redirected to, or null when it
// is already on https://sylvode.org and is served as is.
export function canonicalLocation(url) {
  if (url.hostname !== WWW_HOST && url.protocol !== 'http:') return null;
  return CANONICAL_ORIGIN + url.pathname + url.search;
}

export function redirectResponse(location) {
  return new Response(null, { status: 301, headers: { Location: location, ...REDIRECT_HEADERS } });
}
