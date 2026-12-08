// 對真實 Worker 驗證票證端點與 CORS 的來源白名單。
// 用法：`npx wrangler dev --local --port 8788 --inspector-port 9230`（沿用 wrangler.toml 的 game.yanchen.app 路由），Worker 以正式網域規則執行，
// 再 `BASE_URL=http://localhost:8788 node scripts/origin-check.mjs`。
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { verifyTicket } from './ticket.mjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8788';
const OUT = process.env.SHOT_DIR ?? 'docs/screenshots';
const GAMES = {
  j7: 'https://j7.yanchen.app',
  'cheaty-mages': 'https://ws.yanchen.app',
  'taipei-bike': 'https://bike.yanchen.app',
  'sea-salt-paper': 'https://salt.yanchen.app',
  memory: 'https://memory.yanchen.app',
};
const UNTRUSTED = ['https://html.yanchen.app', 'https://evil.yanchen.app', 'https://yanchen.app'];
const results = [];

function step(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

async function call(path, { origin, cookie, method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(origin ? { Origin: origin } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => null);
  return { status: response.status, acao: response.headers.get('Access-Control-Allow-Origin'), headers: response.headers, json };
}

const email = `origin-${Date.now()}@example.com`;
const password = process.env.LOBBY_TEST_PASSWORD ?? `Test-${randomUUID()}`;
const register = await call('/api/auth/register', { origin: GAMES.j7, method: 'POST', body: { name: '來源測試', email, password } });
const setCookie = register.headers.get('Set-Cookie') ?? '';
const cookie = setCookie.split(';')[0];
step('已登記遊戲來源可註冊', register.status === 200 && cookie.startsWith('yc_game_session='), `status=${register.status}`);

const login = await call('/api/auth/login', { origin: GAMES['cheaty-mages'], method: 'POST', body: { email, password } });
const loginCookie = (login.headers.get('Set-Cookie') ?? '').split(';')[0];
step('已登記遊戲來源可登入', login.status === 200 && loginCookie.startsWith('yc_game_session='), `status=${login.status}`);

const jwks = (await call('/.well-known/jwks.json')).json;

for (const origin of UNTRUSTED) {
  const session = await call('/api/session', { origin, cookie });
  step(`${origin} 讀 session 沒有 CORS 授權`, session.acao === null && session.headers.get('Access-Control-Allow-Credentials') === null, `acao=${session.acao}`);
  const preflight = await call('/api/ticket?aud=j7', { origin, method: 'OPTIONS' });
  step(`${origin} 預檢沒有 CORS 授權`, preflight.acao === null, `status=${preflight.status}`);
  const ticket = await call('/api/ticket?aud=j7', { origin, cookie });
  step(`${origin} 取票被拒 403`, ticket.status === 403 && ticket.acao === null && !ticket.json?.ticket, `status=${ticket.status}`);
  const logout = await call('/api/auth/logout', { origin, cookie, method: 'POST' });
  step(`${origin} 登出 POST 被拒 403`, logout.status === 403, `status=${logout.status}`);
}

const noOrigin = await call('/api/ticket?aud=j7', { cookie });
step('沒有 Origin 取票被拒 403', noOrigin.status === 403 && !noOrigin.json?.ticket, `status=${noOrigin.status}`);
const sameSite = await call('/api/ticket?aud=j7', { cookie, headers: { 'Sec-Fetch-Site': 'same-site' } });
step('同站導覽（無 Origin、Sec-Fetch-Site: same-site）取票被拒 403', sameSite.status === 403, `status=${sameSite.status}`);
const sameOrigin = await call('/api/ticket?aud=j7', { cookie, headers: { 'Sec-Fetch-Site': 'same-origin' } });
step('大廳同源（Sec-Fetch-Site: same-origin）可取票', sameOrigin.status === 200 && Boolean(sameOrigin.json?.ticket), `status=${sameOrigin.status}`);

let issuer = null;
for (const [gameId, origin] of Object.entries(GAMES)) {
  const session = await call('/api/session', { origin, cookie });
  step(`${gameId}（${origin}）讀到 session`, session.acao === origin && session.json?.user?.email === email, `acao=${session.acao}`);
  const ticket = await call(`/api/ticket?aud=${gameId}`, { origin, cookie });
  const verified = ticket.json?.ticket ? verifyTicket(ticket.json.ticket, jwks) : { ok: false, payload: {} };
  issuer = verified.payload?.iss ?? issuer;
  step(`${gameId} 取得自己的票證並通過 JWKS 驗證`, ticket.status === 200 && ticket.acao === origin && verified.ok && verified.payload.aud === gameId, `aud=${verified.payload?.aud} iss=${verified.payload?.iss}`);
  const other = Object.keys(GAMES).find((id) => id !== gameId);
  const crossAud = await call(`/api/ticket?aud=${other}`, { origin, cookie });
  step(`${gameId} 來源取 ${other} 的票被拒 403`, crossAud.status === 403 && !crossAud.json?.ticket, `status=${crossAud.status}`);
}
step('Worker 以正式網域規則執行', issuer === 'https://game.yanchen.app' || issuer === 'http://game.yanchen.app', `iss=${issuer}`);

const good = (await call('/api/ticket?aud=j7', { origin: GAMES.j7, cookie })).json.ticket;
const again = (await call('/api/ticket?aud=j7', { origin: GAMES.j7, cookie })).json.ticket;
const jtiOf = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url')).jti;
step('每張票證有不同的 jti（供遊戲伺服器一次性消耗）', typeof jtiOf(good) === 'string' && jtiOf(good).length > 0 && jtiOf(good) !== jtiOf(again), `jti=${jtiOf(good)} / ${jtiOf(again)}`);
const [h, p, s] = good.split('.');
const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), aud: 'cheaty-mages' })).toString('base64url');
step('竄改 aud 的票證驗不過', verifyTicket(`${h}.${forged}.${s}`, jwks).ok === false);
const flipped = `${s.slice(0, -2)}${s.slice(-2) === 'AA' ? 'BA' : 'AA'}`;
step('竄改簽章的票證驗不過', verifyTicket(`${h}.${p}.${flipped}`, jwks).ok === false);
step('j7 票證的 aud 不是 cheaty-mages（遊戲伺服器據此拒收）', JSON.parse(Buffer.from(p, 'base64url')).aud === 'j7');

const unknown = await call('/api/ticket?aud=evil', { origin: GAMES.j7, cookie });
step('未知遊戲拒發票證 400', unknown.status === 400, `status=${unknown.status}`);
const anonymous = await call('/api/ticket?aud=j7', { origin: GAMES.j7 });
step('未登入取票 401', anonymous.status === 401, `status=${anonymous.status}`);

const logout = await call('/api/auth/logout', { origin: GAMES['sea-salt-paper'], cookie, method: 'POST' });
step('已登記遊戲來源可登出', logout.status === 200 && logout.acao === GAMES['sea-salt-paper'], `status=${logout.status}`);
const after = await call('/api/session', { origin: GAMES.j7, cookie });
step('登出後 session 失效', after.json?.user === null, `user=${JSON.stringify(after.json?.user)}`);

await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/origin-check.json`, JSON.stringify({ base: BASE, issuer, results }, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
