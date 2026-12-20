// Canonical host and scheme for the site. The redirect target is always built
// from this fixed origin plus the request's path and query, never from
// request headers, so no request can choose where it is sent.
export const CANONICAL_ORIGIN = 'https://sylvode.org';
const WWW_HOST = 'www.sylvode.org';

// Exact-path compatibility redirect for historical sylvode.org/install.sh
// references. Pinned to an audited 40-hex commit on raw.githubusercontent.com;
// never a mutable branch, never an HTML page, and never matching any other .sh path.
export const INSTALL_SCRIPT_PATH = '/install.sh';
export const INSTALL_SCRIPT_URL =
  'https://raw.githubusercontent.com/sylvode/tensvode/017ef53c1a61d0845f0055b8f488a41fe3591c65/scripts/install.sh';

const REDIRECT_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'public, max-age=3600'
};

const INSTALL_REDIRECT_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'public, max-age=300'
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

// Returns the pinned installer script URL only for the exact path /install.sh.
export function installScriptLocation(url) {
  if (url.pathname !== INSTALL_SCRIPT_PATH) return null;
  return INSTALL_SCRIPT_URL;
}

export function installRedirectResponse(location = INSTALL_SCRIPT_URL) {
  return new Response(null, { status: 302, headers: { Location: location, ...INSTALL_REDIRECT_HEADERS } });
}
