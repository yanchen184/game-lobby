// 遊戲王統一登入 SDK。遊戲頁面以 <script type="module"> 載入：
//   import { session, ticket, loginUrl, logout } from 'https://game.yanchen.app/sdk/yc-game-auth.js';
// 僅限 game.yanchen.app 遊戲目錄登記的 origins 呼叫；ticket(gameId) 只發給該遊戲自己的 origins。
const ORIGIN = new URL(import.meta.url).origin;

async function call(path, options = {}) {
  const response = await fetch(`${ORIGIN}${path}`, { credentials: 'include', ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error ?? `request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return body;
}

/** 目前登入的玩家；未登入時 user 為 null。 */
export function session() {
  return call('/api/session');
}

/** 取得給指定遊戲的 5 分鐘 ES256 票證，遊戲後端以 /.well-known/jwks.json 驗證。 */
export function ticket(gameId) {
  return call(`/api/ticket?aud=${encodeURIComponent(gameId)}`);
}

/** 大廳登入頁網址，登入後回到 returnTo。 */
export function loginUrl(returnTo = location.href) {
  return `${ORIGIN}/login.html?return=${encodeURIComponent(returnTo)}`;
}

/** 登出大廳帳號（所有遊戲共用同一 session）。 */
export function logout() {
  return call('/api/auth/logout', { method: 'POST' });
}

export const jwksUrl = `${ORIGIN}/.well-known/jwks.json`;
