const ALLOW = {
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '600',
};

/** CORS headers for an API response; only registered game origins (or local dev) get Access-Control-Allow-Origin. */
export function corsHeaders(request, url, policy) {
  const origin = request.headers.get('Origin');
  if (!origin || origin === url.origin || !policy.isAllowedOrigin(origin, url.hostname)) return { Vary: 'Origin' };
  return { 'Access-Control-Allow-Origin': origin, ...ALLOW, Vary: 'Origin' };
}

/** POST must come from the lobby itself or a registered game origin. */
export function isAllowedPost(request, url, policy) {
  const origin = request.headers.get('Origin');
  return origin === url.origin || policy.isAllowedOrigin(origin, url.hostname);
}

/**
 * A ticket for gameId is issued only to that game's own origins, the lobby itself, or local dev.
 * Browsers omit Origin on same-origin GET, so a request without Origin passes only with Sec-Fetch-Site: same-origin.
 */
export function mayIssueTicket(request, url, gameId, policy) {
  const origin = request.headers.get('Origin');
  if (origin) return origin === url.origin || policy.mayRequestTicket(origin, gameId, url.hostname);
  return request.headers.get('Sec-Fetch-Site') === 'same-origin';
}
