# 遊戲王大廳

game.yanchen.app 的遊戲入口：列出所有遊戲，並提供跨 *.yanchen.app 的統一帳號。

```
瀏覽器 → Cloudflare Worker（public/ 靜態頁 + /api/*）→ Durable Object AccountStore（SQLite：帳號、session、遊玩紀錄）
遊戲頁 → /sdk/yc-game-auth.js → /api/ticket?aud=<遊戲 id> → 遊戲後端以 /.well-known/jwks.json 驗 ES256 票證
```

## 本機開發

1. `npm install`
2. `npx playwright install chromium`
3. `npm run dev`（http://localhost:8787）
4. `npm test`（單元測試）
5. `BASE_URL=http://localhost:8787 SHOT_DIR=docs/screenshots/local npm run test:e2e`（瀏覽器流程＋截圖）

## 部署

1. 設定環境變數 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`
2. `npm run deploy`
3. `BASE_URL=https://game.yanchen.app SHOT_DIR=docs/screenshots/prod npm run test:e2e`

只會建立 Worker `game-lobby` 與自訂網域 game.yanchen.app，不動其他子網域。

## 東西放哪

| 路徑 | 內容 |
|------|------|
| `src/games.json` | 遊戲目錄：名稱、玩法、人數、狀態、網址、插畫；`sections` 是分區順序，`games` 的排列就是卡片順序 |
| `src/worker.js` | 路由、cookie、CORS |
| `src/account-store.js` | Durable Object：帳號、session、票證簽發、遊玩紀錄 |
| `public/` | 大廳、登入頁、SDK |
| `public/_headers` | 靜態檔安全標頭；`/sdk/*` 允許跨來源載入 |
| `scripts/build_assets.py` | `assets/*.png` → `public/assets/*.webp`，並寫回 games.json 的 image |
| `scripts/e2e.mjs` | Playwright 流程驗證 |
| `docs/integration-status.md` | 各遊戲接入大廳帳號的狀態 |
| `docs/prototype/` | 最初的靜態雛形 |

## API

| 方法 | 路徑 | 說明 |
|------|------|------|
| GET | `/api/games` | 遊戲目錄 |
| GET | `/api/session` | 目前登入者與最近遊玩；未登入 `user: null` |
| POST | `/api/auth/register` | `{name,email,password}` |
| POST | `/api/auth/login` | `{email,password}` |
| POST | `/api/auth/logout` | 清除 session |
| GET | `/api/ticket?aud=<id>` | 5 分鐘 ES256 票證，`aud` 必須是目錄內的遊戲 id，且請求來源必須是該遊戲登記的 `origins`；每張票證帶唯一的 `jti` |
| POST | `/api/plays` | `{gameId}` 記錄遊玩 |
| GET | `/.well-known/jwks.json` | 票證公鑰 |

Session cookie `yc_game_session`：HttpOnly、Secure、SameSite=Lax、Domain=.yanchen.app。

## 來源白名單

每款遊戲在 `src/games.json` 的 `origins` 登記它的頁面來源（完整 origin，例如 `https://j7.yanchen.app`）。其他 `*.yanchen.app` 子網域（例如可上傳 HTML 的 `html.yanchen.app`）一律不信任。

| 請求 | 允許的來源 |
|------|-----------|
| `GET /api/ticket?aud=<id>` | 遊戲 `<id>` 自己的 `origins`；大廳同源（瀏覽器送 `Sec-Fetch-Site: same-origin`）。沒有 Origin 的其他請求回 403 |
| 其他 API 的 CORS（`Access-Control-Allow-Origin` + credentials） | 所有遊戲 `origins` 的聯集 |
| POST | 大廳同源或所有遊戲 `origins` 的聯集，否則 403 |
| 登入後導回（`login.html?return=`） | 大廳同源路徑或已登記的遊戲 origin |
| `/.well-known/jwks.json` | 任何來源（`*`，公鑰） |

大廳本身跑在 localhost 時，`http://localhost`、`http://127.0.0.1` 的任何埠都視為已登記，供本機開發與各遊戲 CI 使用。

網址不在 `*.yanchen.app` 的遊戲不登記 `origins`，大廳只提供連結。

新遊戲上線到自己的子網域時，把該 origin 加進 `origins` 並重新部署大廳，否則 SDK 的 `session()`、`ticket()` 會被瀏覽器擋下。

## 遊戲接入

```js
import { session, ticket, loginUrl } from 'https://game.yanchen.app/sdk/yc-game-auth.js';
const { user } = await session();
if (!user) location.assign(loginUrl());
const { ticket: jwt } = await ticket('j7'); // 送給遊戲後端，用 JWKS 驗 iss=https://game.yanchen.app、aud=j7
```

各遊戲接入狀態見 `docs/integration-status.md`：詐賭巫師已實作伺服器驗票並在本機實測（yanchen184/cheaty-mages#25，未部署），其餘遊戲尚未接入。
