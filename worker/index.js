// Worker entry: www.sylvode.org and plain http are sent to the canonical
// https://sylvode.org URL; the exact legacy path /install.sh is answered with
// a 302 to the commit-pinned Tensvode installer script; every other request
// goes to the static assets unchanged (_headers, _redirects, html_handling and
// not_found_handling apply).
import { canonicalLocation, installRedirectResponse, installScriptLocation, redirectResponse } from './redirect.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const location = canonicalLocation(url);
    if (location !== null) return redirectResponse(location);
    const install = installScriptLocation(url);
    if (install !== null) return installRedirectResponse(install);
    return env.ASSETS.fetch(request);
  }
};
