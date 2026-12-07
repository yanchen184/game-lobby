/**
 * 登入後導回的目標。回傳經 URL 解析後的絕對網址：大廳同源，或 gameOrigins 內的 https origin；其他一律回大廳首頁。
 * 回傳絕對網址而非 pathname：pathname 可能是 `//host/...`，交給 location.assign 會被當成協定相對網址導往外站。
 */
export function safeReturnTarget(value, lobbyOrigin, gameOrigins) {
  const lobby = new URL(lobbyOrigin);
  const home = new URL('/', lobby).href;
  if (typeof value !== 'string' || value === '') return home;
  let url;
  try {
    url = new URL(value, lobby);
  } catch {
    return home;
  }
  if (url.origin === lobby.origin) return url.href;
  if (url.protocol === 'https:' && gameOrigins.has(url.origin)) return url.href;
  return home;
}
