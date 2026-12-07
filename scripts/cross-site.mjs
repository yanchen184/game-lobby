// 在 game.yanchen.app 登入後，從已登記來源的遊戲頁載入 SDK，確認同一 session 可用，並取得該遊戲自己的票證。
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL ?? 'https://game.yanchen.app';
const GAME_PAGES = (process.env.GAME_PAGES ?? 'https://j7.yanchen.app/,https://salt.yanchen.app/').split(',');
const OUT = process.env.SHOT_DIR ?? 'docs/screenshots/prod';
const catalog = await fetch(`${BASE}/api/games`).then((r) => r.json());
const gameIdOf = (url) => catalog.games.find((g) => g.origins?.includes(new URL(url).origin))?.id;
const email = `sso-${Date.now()}@example.com`;

const browser = await chromium.launch();
let failed = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-TW' });
  const page = await context.newPage();
  await page.goto(`${BASE}/login.html?mode=register`);
  const form = page.locator('#form-register');
  await form.locator('[name=name]').fill('跨站測試');
  await form.locator('[name=email]').fill(email);
  await form.locator('[name=password]').fill('sso-password-123');
  await form.locator('button[type=submit]').click();
  await page.waitForSelector('#account-button:not([hidden])');

  for (const url of GAME_PAGES) {
    const host = new URL(url).hostname;
    await page.goto(url);
    const result = await page.evaluate(async ([sdk, gameId]) => {
      try {
        const auth = await import(sdk);
        const { user } = await auth.session();
        const { ticket } = await auth.ticket(gameId);
        return { ok: true, name: user?.name, origin: location.origin, ticketParts: ticket.split('.').length };
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    }, [`${BASE}/sdk/yc-game-auth.js`, gameIdOf(url)]);
    const ok = result.ok && result.name === '跨站測試' && result.ticketParts === 3;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${host} 讀到大廳登入 — ${JSON.stringify(result)}`);
    await page.screenshot({ path: `${OUT}/12-sso-${host.split('.')[0]}.png` });
  }

  await page.goto(GAME_PAGES[0]);
  const loggedOut = await page.evaluate(async (sdk) => {
    const auth = await import(sdk);
    await auth.logout();
    return (await auth.session()).user;
  }, `${BASE}/sdk/yc-game-auth.js`);
  if (loggedOut !== null) failed++;
  console.log(`${loggedOut === null ? 'PASS' : 'FAIL'}  從遊戲頁登出後大廳 session 失效`);
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
