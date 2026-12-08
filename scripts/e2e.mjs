// 以真實瀏覽器跑大廳 happy flow 並截圖。用法：先 `npm run dev`，再 `BASE_URL=http://localhost:8787 npm run test:e2e`。
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { verifyTicket } from './ticket.mjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const OUT = process.env.SHOT_DIR ?? 'docs/screenshots';
const email = `e2e-${Date.now()}@example.com`;
const password = process.env.LOBBY_TEST_PASSWORD ?? `Test-${randomUUID()}`;
const results = [];
const catalog = JSON.parse(await readFile(new URL('../src/games.json', import.meta.url), 'utf8'));
const games = Array.isArray(catalog) ? catalog : catalog.games;
const total = games.length;
const liveTotal = games.filter((g) => g.status === 'live').length;

function step(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

const settle = (p) => p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-TW' });
  const page = await desktop.newPage();
  page.on('pageerror', (e) => step('無前端例外', false, e.message));

  await page.goto(BASE);
  await page.waitForSelector('.card');
  const cards = await page.locator('.card').count();
  step(`目錄列出 ${total} 款遊戲`, cards === total, `${cards} 張卡`);
  const live = await page.locator('.status-live').count();
  step(`只有 ${liveTotal} 款標示可遊玩`, live === liveTotal, `${live} 款`);
  await page.screenshot({ path: `${OUT}/01-desktop-guest.png`, fullPage: true });

  await page.fill('#search', '棋');
  await page.waitForTimeout(200);
  const searched = await page.locator('.card .card-title').allTextContents();
  step('搜尋「棋」', searched.length > 0 && searched.length < total, searched.join('、'));
  await page.screenshot({ path: `${OUT}/02-search.png` });
  await page.fill('#search', '');
  await page.getByRole('button', { name: '卡牌', exact: true }).click();
  const cardGames = await page.locator('.card .card-title').allTextContents();
  step('分類「卡牌」', cardGames.length > 0 && cardGames.length < total, cardGames.join('、'));
  await page.screenshot({ path: `${OUT}/03-filter-card.png` });
  await page.getByRole('button', { name: '全部', exact: true }).click();

  await page.locator('.card[data-id="love-letter"] .card-title button').click();
  await page.waitForSelector('#detail[open]');
  await settle(page);
  const detailText = await page.locator('#detail').innerText();
  const loveLetter = games.find((game) => game.id === 'love-letter');
  const playLink = page.locator('#detail a.btn-play');
  if (loveLetter.status === 'live') {
    step('情書詳情提供正式遊戲入口', (await playLink.getAttribute('href')) === loveLetter.url);
  } else {
    step('情書整備中且無開始按鈕', /整備中/.test(detailText) && (await playLink.count()) === 0);
  }
  await page.screenshot({ path: `${OUT}/04-detail-love-letter.png` });
  await page.locator('#detail-close').click();

  await page.getByRole('link', { name: '登入' }).click();
  await page.getByRole('tab', { name: '註冊' }).click();
  const form = page.locator('#form-register');
  await form.locator('[name=name]').fill('測試玩家');
  await form.locator('[name=email]').fill(email);
  await form.locator('[name=password]').fill(password);
  await page.screenshot({ path: `${OUT}/05-register.png` });
  await form.locator('button[type=submit]').click();
  await page.waitForURL(`${BASE}/`);
  await page.waitForSelector('#account-button:not([hidden])');
  step('註冊後回大廳並顯示暱稱', (await page.locator('#account-name').innerText()) === '測試玩家');
  step(
    '頭像是中性圖示，不取暱稱字母',
    (await page.locator('#avatar').innerText()).trim() === '' && (await page.locator('#avatar svg use').count()) === 1,
  );

  const cookies = await desktop.cookies();
  const cookie = cookies.find((c) => c.name === 'yc_game_session');
  step('Session cookie 為 HttpOnly', Boolean(cookie?.httpOnly), cookie ? `sameSite=${cookie.sameSite}` : 'missing');

  const session = await page.evaluate(() => fetch('/api/session').then((r) => r.json()));
  step('/api/session 回傳登入者', session.user?.email === email);

  const ticket = await page.evaluate(() => fetch('/api/ticket?aud=j7').then((r) => r.json()));
  const jwks = await page.evaluate(() => fetch('/.well-known/jwks.json').then((r) => r.json()));
  const verified = verifyTicket(ticket.ticket, jwks);
  step('票證可用 JWKS 驗證', verified.ok && verified.payload.aud === 'j7' && verified.payload.sub === session.user.id, `aud=${verified.payload.aud}`);
  const badAud = await page.evaluate(() => fetch('/api/ticket?aud=evil').then((r) => r.status));
  step('未知遊戲拒發票證', badAud === 400);

  const [popup] = await Promise.all([
    desktop.waitForEvent('page'),
    page.locator('.card[data-id="sea-salt-paper"] a.btn-play').click(),
  ]);
  step('開始遊戲開啟正確網址', popup.url().startsWith('https://salt.yanchen.app'), popup.url());
  await popup.close();
  await page.waitForSelector('#recent:not([hidden])');
  const recent = await page.locator('#recent-list').innerText();
  step('最近遊玩記錄切換的遊戲', recent.includes('海鹽與紙'), recent.replace(/\n/g, '、'));
  await page.screenshot({ path: `${OUT}/06-desktop-signed-in.png`, fullPage: true });

  await page.locator('#account-button').click();
  await page.screenshot({ path: `${OUT}/07-account-menu.png` });
  await page.locator('#logout-button').click();
  await page.waitForSelector('#login-link:not([hidden])');
  const after = await page.evaluate(() => fetch('/api/session').then((r) => r.json()));
  step('登出後 session 失效', after.user === null);
  const replay = await fetch(`${BASE}/api/session`, { headers: { Cookie: `yc_game_session=${cookie?.value}` } }).then((r) => r.json());
  step('舊 session token 無法再用', replay.user === null);

  await page.goto(`${BASE}/login.html`);
  await page.locator('#form-login [name=email]').fill(email);
  await page.locator('#form-login [name=password]').fill('wrong-password');
  await page.locator('#form-login button[type=submit]').click();
  await page.waitForSelector('#form-login .error:not([hidden])');
  step('錯誤密碼顯示錯誤', /不正確/.test(await page.locator('#form-login .error').innerText()));
  await page.screenshot({ path: `${OUT}/08-login-error.png` });
  await page.locator('#form-login [name=password]').fill(password);
  await page.locator('#form-login button[type=submit]').click();
  await page.waitForSelector('#account-button:not([hidden])');
  step('重新登入成功並保留最近遊玩', (await page.locator('#recent-list').innerText()).includes('海鹽與紙'));

  const crossOrigin = await fetch(`${BASE}/api/auth/logout`, { method: 'POST', headers: { Origin: 'https://evil.example' } });
  step('外部來源 POST 被拒', crossOrigin.status === 403);

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'zh-TW' });
  const phone = await mobile.newPage();
  await phone.goto(BASE);
  await phone.waitForSelector('.card');
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  step('手機無水平捲動', overflow <= 0, `overflow=${overflow}`);
  await phone.screenshot({ path: `${OUT}/09-mobile-top.png` });
  await phone.screenshot({ path: `${OUT}/10-mobile-full.png`, fullPage: true });
  await phone.locator('.card[data-id="j7"] .card-title button').click();
  await phone.waitForSelector('#detail[open]');
  await settle(phone);
  await phone.screenshot({ path: `${OUT}/11-mobile-detail.png` });
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
