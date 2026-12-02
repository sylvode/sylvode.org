// Worker entry: www.sylvode.org and plain http are sent to the canonical
// https://sylvode.org URL; every other request goes to the static assets
// unchanged (_headers, _redirects, html_handling and not_found_handling apply).
import { canonicalLocation, redirectResponse } from './redirect.js';

export default {
  async fetch(request, env) {
    const location = canonicalLocation(new URL(request.url));
    if (location !== null) return redirectResponse(location);
    return env.ASSETS.fetch(request);
  }
};
