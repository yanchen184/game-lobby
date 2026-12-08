// 以真實瀏覽器驗證登入後導回（login.html?return=）只會去大廳同源或已登記的 https 遊戲 origin。
// 用法：先 `npm run dev`，再 `BASE_URL=http://localhost:8787 node scripts/return-check.mjs`。
// 大廳以外的網址一律由 Playwright 攔截並回應標記頁，不會真的連到外站。
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787';
const OUT = process.env.SHOT_DIR ?? 'docs/screenshots';
const LOBBY = new URL(BASE).origin;
const email = `return-${Date.now()}@example.com`;
const password = process.env.LOBBY_TEST_PASSWORD ?? `Test-${randomUUID()}`;
const results = [];

function step(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
}

// 這些 return 值都必須留在大廳同源。
const STAY = [
  ['大廳網址後接雙斜線', `${LOBBY}//evil.example/pwn`],
  ['正式大廳網址後接雙斜線', 'https://game.yanchen.app//evil.example/pwn'],
  ['協定相對網址', '//evil.example/pwn'],
  ['斜線加反斜線', '/\\evil.example/pwn'],
  ['大廳網址後接斜線加反斜線', `${LOBBY}/\\evil.example/pwn`],
  ['斜線之間夾 tab', '/\t/evil.example/pwn'],
  ['編碼的雙斜線', '/%2F%2Fevil.example/pwn'],
  ['編碼的反斜線', '/%5Cevil.example/pwn'],
  ['javascript: 協定', 'javascript:alert(document.domain)'],
  ['data: 協定', 'data:text/html,<p>pwn</p>'],
  ['已登記遊戲的 http 降級', 'http://j7.yanchen.app/'],
  ['外站', 'https://evil.example/'],
  ['未登記子網域', 'https://html.yanchen.app/x/'],
  ['仿冒網域', 'https://j7.yanchen.app.evil.example/'],
  ['帳密欄位夾帶外站', 'https://j7.yanchen.app@evil.example/'],
];

// 這些 return 值必須原樣導回。
const GO = [
  ['大廳同源路徑', '/#games', `${LOBBY}/#games`],
  ['大廳同源完整網址', `${LOBBY}/?from=check#games`, `${LOBBY}/?from=check#games`],
  ['已登記遊戲 origin', 'https://j7.yanchen.app/play?room=1', 'https://j7.yanchen.app/play?room=1'],
];

async function login(page, value) {
  await page.goto(`${BASE}/login.html?return=${encodeURIComponent(value)}`);
  await page.locator('#form-login [name=email]').fill(email);
  await page.locator('#form-login [name=password]').fill(password);
  const loginUrl = page.url();
  await page.locator('#form-login button[type=submit]').click();
  await page.waitForURL((url) => url.href !== loginUrl, { timeout: 10_000 });
  await page.waitForLoadState('domcontentloaded');
  return page.url();
}

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-TW' });
  const external = [];
  await context.route((url) => url.origin !== LOBBY, (route) => {
    if (!route.request().isNavigationRequest()) return route.abort();
    external.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: `<h1>EXTERNAL ${new URL(route.request().url()).host}</h1>` });
  });

  const setup = await context.newPage();
  await setup.goto(`${BASE}/login.html?mode=register`);
  const form = setup.locator('#form-register');
  await form.locator('[name=name]').fill('導回測試');
  await form.locator('[name=email]').fill(email);
  await form.locator('[name=password]').fill(password);
  await form.locator('button[type=submit]').click();
  await setup.waitForURL(`${LOBBY}/`);
  step('註冊後無 return 回到大廳首頁', setup.url() === `${LOBBY}/`, setup.url());
  await setup.close();

  for (const [index, [name, value]] of STAY.entries()) {
    const page = await context.newPage();
    const before = external.length;
    const landed = await login(page, value).catch((error) => `error: ${error.message}`);
    const ok = new URL(landed, 'about:blank').origin === LOBBY && external.length === before;
    step(`${name} 留在大廳`, ok, `${JSON.stringify(value)} → ${landed}`);
    if (index < 2) await page.screenshot({ path: `${OUT}/return-${index + 1}-stay.png` });
    await page.close();
  }

  for (const [index, [name, value, expected]] of GO.entries()) {
    const page = await context.newPage();
    const landed = await login(page, value).catch((error) => `error: ${error.message}`);
    step(`${name} 正確導回`, landed === expected, `${JSON.stringify(value)} → ${landed}`);
    await page.screenshot({ path: `${OUT}/return-go-${index + 1}.png` });
    await page.close();
  }

  const leaked = external.filter((url) => !url.startsWith('https://j7.yanchen.app/'));
  step('沒有任何導覽送往已登記遊戲以外的外站', leaked.length === 0, leaked.join(', '));
} finally {
  await browser.close();
  await writeFile(`${OUT}/return-check.json`, JSON.stringify(results, null, 2));
}
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
