import catalog from './games.json';
import { AccountStore, SESSION_TTL_SECONDS } from './account-store.js';
import { isAllowedOrigin } from './validate.js';

export { AccountStore };

const COOKIE_NAME = 'yc_game_session';
const GAME_IDS = new Set(catalog.games.map((g) => g.id));
const MAX_BODY_BYTES = 4096;

function readCookie(request, name) {
  const header = request.headers.get('Cookie') ?? '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

function sessionCookie(url, token, maxAge) {
  const domain = url.hostname.endsWith('yanchen.app') ? '; Domain=.yanchen.app' : '';
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}${domain}`;
}

function corsHeaders(request, url) {
  const origin = request.headers.get('Origin');
  if (!origin || origin === url.origin || !isAllowedOrigin(origin, url.hostname)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function json(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders },
  });
}

async function readJson(request) {
  const type = request.headers.get('Content-Type') ?? '';
  if (!type.startsWith('application/json')) return null;
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function store(env) {
  return env.ACCOUNTS.get(env.ACCOUNTS.idFromName('global'));
}

function fromResult(result, cors, extraHeaders = {}) {
  if (!result.ok) return json({ error: result.error }, result.status, cors);
  const { ok, token, status, ...body } = result;
  return json(body, 200, { ...cors, ...extraHeaders });
}

async function handleApi(request, env, url) {
  const cors = corsHeaders(request, url);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const origin = request.headers.get('Origin');
  if (request.method === 'POST' && origin !== url.origin && !isAllowedOrigin(origin, url.hostname)) {
    return json({ error: '不允許的來源。' }, 403);
  }

  const token = readCookie(request, COOKIE_NAME);
  const accounts = store(env);
  const route = `${request.method} ${url.pathname}`;

  switch (route) {
    case 'GET /api/games':
      return json(catalog, 200, { ...cors, 'Cache-Control': 'public, max-age=300' });
    case 'GET /api/session':
      return fromResult(await accounts.session(token), cors);
    case 'POST /api/auth/register':
    case 'POST /api/auth/login': {
      const body = await readJson(request);
      if (!body) return json({ error: '請以 JSON 送出表單。' }, 400, cors);
      const clientId = request.headers.get('CF-Connecting-IP') ?? 'local';
      const result = url.pathname.endsWith('register')
        ? await accounts.register(body, clientId)
        : await accounts.login(body);
      if (!result.ok) return fromResult(result, cors);
      return fromResult(result, cors, { 'Set-Cookie': sessionCookie(url, result.token, SESSION_TTL_SECONDS) });
    }
    case 'POST /api/auth/logout':
      await accounts.logout(token);
      return json({ ok: true }, 200, { ...cors, 'Set-Cookie': sessionCookie(url, '', 0) });
    case 'GET /api/ticket': {
      const audience = url.searchParams.get('aud');
      if (!GAME_IDS.has(audience)) return json({ error: '未知的遊戲。' }, 400, cors);
      return fromResult(await accounts.ticket(token, audience, url.origin), cors);
    }
    case 'POST /api/plays': {
      const body = await readJson(request);
      if (!body || !GAME_IDS.has(body.gameId)) return json({ error: '未知的遊戲。' }, 400, cors);
      return fromResult(await accounts.recordPlay(token, body.gameId), cors);
    }
    default:
      return json({ error: '找不到這個 API。' }, 404, cors);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/.well-known/jwks.json') {
        return json(await store(env).jwks(), 200, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' });
      }
      if (url.pathname.startsWith('/api/')) return await handleApi(request, env, url);
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error('request failed', url.pathname, error);
      return json({ error: '系統暫時無法處理，請稍後再試。' }, 500);
    }
  },
};
