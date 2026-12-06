# 各遊戲接入大廳帳號

2026-12-06 狀態。「接入」= 遊戲伺服器用 `/.well-known/jwks.json` 驗票證，不是只放連結。

| 遊戲 | id | 線上網址 | 接入狀態 | 證據／下一步 |
|------|----|----------|----------|--------------|
| 詐賭巫師 | `cheaty-mages` | ws.yanchen.app | 已實作，未合併、未部署 | yanchen184/cheaty-mages#25；本機 round-trip 11/11（該 repo `docs/lobby-sso.md`）。合併後該 repo 的 CD 會部署到正式站 |
| 戰旗 J7 Reborn | `j7` | j7.yanchen.app | 未接入 | 最新原始碼在 Mac，需在 Mac 上接 |
| 台北狂騎 | `taipei-bike` | bike.yanchen.app | 未接入 | 需先確認有無可驗票的伺服器 |
| 海鹽與紙 | `sea-salt-paper` | salt.yanchen.app | 未接入 | Firebase 專案，需一個能驗 ES256 票證的後端（例如換發 Firebase custom token） |
| 永恆山谷 | `vale` | — | 未上線 | 上線後再接 |
| 情書 | `love-letter` | — | 未上線 | 同上 |
| 記憶翻牌 | `memory` | GitHub Pages＋Railway 對戰伺服器（舊版，未含帳號） | 已實作，未合併、未部署 | yanchen184/memory-battle#2；本機 round-trip 14/14（該 repo `docs/lobby-sso.md`）。前端不在 *.yanchen.app，登入後無法導回遊戲；未以帳號去重座位、重連不認帳號 |
| 西洋棋 | `chess` | — | 未上線 | 同上 |
| 黑白棋 | `reversi` | — | 未上線 | 同上 |
| 自走棋 | `auto-chess` | — | 未上線 | 同上 |
| 殺戮尖塔 | `spire` | — | 未上線 | 同上 |
| 倒球 | `ball-sort` | — | 未上線 | 同上 |
| 21 點 | `blackjack` | — | 未上線 | 同上 |
| 自行車策略 | `cycling-strategy` | — | 未上線 | 同上 |
| 風馳電掣 | `cycling-tactics` | — | 未上線 | 同上 |

## 接入步驟（以詐賭巫師為範本）

1. 遊戲前端載入 `https://game.yanchen.app/sdk/yc-game-auth.js`，`session()` 判斷是否登入，`ticket('<id>')` 取票證。
2. 票證送到遊戲自己的伺服器，用 JWKS 驗 ES256 簽章，檢查 `iss=https://game.yanchen.app`、`aud` 含遊戲 id、`exp`。
3. 伺服器以 `sub` 當帳號 id、`name` 當顯示名稱；驗證失敗回 401。
4. 登出呼叫 SDK `logout()`，會清掉所有 *.yanchen.app 的大廳 session。

只有前端、沒有伺服器的遊戲，前端自行驗票無法防偽造，不算接入。

## 插畫

`assets/` 已有 5 款插畫（戰旗 J7、台北狂騎、海鹽與紙、永恆山谷、情書），其餘 10 款以「插畫製作中」佔位。戰旗 J7 插畫未核對是否符合遊戲美術。見 `docs/pixel-match/README.md`。
