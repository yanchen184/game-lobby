# 各遊戲接入大廳帳號

2026-12-06 狀態。「接入」= 遊戲伺服器用 `/.well-known/jwks.json` 驗票證，不是只放連結。

「登記來源」= `src/games.json` 的 `origins`。大廳只對登記來源開放 session 與票證，未登記的遊戲在正式站拿不到票證（本機 localhost 不受影響）。

| 遊戲 | id | 線上網址 | 登記來源 | 接入狀態 | 證據／下一步 |
|------|----|----------|----------|----------|--------------|
| 詐賭巫師 | `cheaty-mages` | ws.yanchen.app | `https://ws.yanchen.app` | 已接入並上線（yanchen184/cheaty-mages#27、#28；#25 的提交經 #27 合併） | 2026-12-08 正式站驗收 10/10：兩個大廳帳號（桌機 1440、手機 390）登入，`/api/lobby/me` 帶票證 200、無票證 401，同房加一台電腦打到最終排名，回大廳連結指向正式大廳 |
| 戰旗 J7 Reborn | `j7` | j7.yanchen.app | `https://j7.yanchen.app` | 未接入 | 最新原始碼在 Mac，需在 Mac 上接 |
| 台北狂騎 | `taipei-bike` | bike.yanchen.app | `https://bike.yanchen.app` | 未接入 | 需先確認有無可驗票的伺服器 |
| 海鹽與紙 | `sea-salt-paper` | salt.yanchen.app | `https://salt.yanchen.app` | 未接入 | Firebase 專案，需一個能驗 ES256 票證的後端（例如換發 Firebase custom token） |
| 永恆山谷 | `vale` | — | — | 未上線 | 上線後再接 |
| 情書 | `love-letter` | love.yanchen.app（Cloudflare Worker `love-letter`，對局與驗票都在同一個 Worker） | `https://love.yanchen.app` | 已上線（yanchen184/board-game-love-letter#2、#3、#4） | 2026-12-08 正式站驗收：從大廳卡片進入，桌機 1440 與手機 390 兩個大廳帳號同房打完一場並登出 |
| 記憶翻牌 | `memory` | GitHub Pages＋Railway 對戰伺服器（舊版，未含帳號） | `https://memory.yanchen.app`（規劃網域，DNS 尚未建立） | 已實作，未合併、未部署 | yanchen184/memory-battle#2；本機 round-trip 14/14（該 repo `docs/lobby-sso.md`）。前端不在 *.yanchen.app，登入後無法導回遊戲；未以帳號去重座位、重連不認帳號 |
| 西洋棋 | `chess` | — | — | 未上線 | 同上 |
| 黑白棋 | `reversi` | reversi.yanchen.app（Cloudflare Worker） | `https://reversi.yanchen.app` | 已接入並上線（yanchen184/react-reversi-game#3、#4） | 正式站驗收桌機 1440、手機 390 2/2：大廳登入、點卡片以大廳身分進入、打完一局、登出（該 repo `docs/lobby-sso.md`） |
| 自走棋 | `auto-chess` | — | — | 未上線 | 同上 |
| 殺戮尖塔 | `spire` | — | — | 未上線 | 同上 |
| 倒球 | `ball-sort` | — | — | 未上線 | 同上 |
| 21 點 | `blackjack` | blackjack.yanchen.app（Cloudflare Worker） | `https://blackjack.yanchen.app` | 已上線，正式環境實測可玩（2026-12-08） | yanchen184/blackjack-game#3；同一支 Worker 服務前端、`/api/blackjack/*` 與 `/ws/blackjack`，票證 `jti` 只能用一次 |
| 自行車策略 | `cycling-strategy` | cycling-strategy.yanchen.app | `https://cycling-strategy.yanchen.app` | 已上線，2026-12-08 正式環境驗收通過 | yanchen184/cycling-strategy-game；同一支 Worker 服務前端與 `/api/*`，每個帳號一個 Durable Object，票證 `jti` 只能用一次 |
| 風馳電掣 | `cycling-tactics` | — | — | 未上線 | 同上 |

## 接入步驟（以詐賭巫師為範本）

1. 遊戲前端部署到自己的 `*.yanchen.app` 子網域，並把該 origin 加進大廳 `src/games.json` 的 `origins`（部署大廳後生效）。
2. 遊戲前端載入 `https://game.yanchen.app/sdk/yc-game-auth.js`，`session()` 判斷是否登入，`ticket('<id>')` 取票證。
3. 票證送到遊戲自己的伺服器，用 JWKS 驗 ES256 簽章，檢查 `iss=https://game.yanchen.app`、`aud` 含遊戲 id、`exp`；要一次性消耗時以 `jti` 記錄已用過的票證。
4. 伺服器以 `sub` 當帳號 id、`name` 當顯示名稱；驗證失敗回 401。
5. 登出呼叫 SDK `logout()`，會清掉大廳 session，所有遊戲同時登出。

只有前端、沒有伺服器的遊戲，前端自行驗票無法防偽造，不算接入。

## 插畫

`assets/` 已有 5 款插畫（戰旗 J7、台北狂騎、海鹽與紙、永恆山谷、情書），其餘 10 款以「插畫製作中」佔位。戰旗 J7 插畫未核對是否符合遊戲美術。見 `docs/pixel-match/README.md`。

## 相容性紀錄（2026-12-07，來源白名單與 jti）

| 遊戲 | 狀況 |
|---|---|
| J7 | 只從 `https://j7.yanchen.app` 取票，已登記。一次性消耗（j7-reborn#2，commit `6254130`）有 `jti` 時以 `sha256("jti:"+jti)` 為一次性編號，沒有時退回 payload 雜湊；J7 端不用改程式。J7 本機 roundtrip 是 localhost:5180 對大廳 localhost:8787，仍可取票。 |
| 21 點 | 已登記 `https://blackjack.yanchen.app`，卡片連到 `https://blackjack.yanchen.app/`。CI 用 localhost 大廳，不受影響。 |
| 記憶翻牌 | 已登記 `https://memory.yanchen.app`，DNS 尚未建立。 |
