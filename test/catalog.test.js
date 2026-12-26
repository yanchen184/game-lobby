import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const catalog = JSON.parse(readFileSync(new URL('../src/games.json', import.meta.url), 'utf8'));
const REQUIRED = ['台北狂騎', '海鹽與紙', '永恆山谷', '情書', '記憶翻牌', '西洋棋', '黑白棋', '燼光長階', '倒球', '21 點', '自行車策略', '戰旗 J7', '詐賭巫師', '小綠園', '潮燈', '套索甩尾', '光根', '像素壁球', '網球對戰', '像素羽球', '密室逃脫'];

test('catalog lists every confirmed game', () => {
  const names = catalog.games.map((g) => g.name).join('|');
  for (const name of REQUIRED) assert.ok(names.includes(name), `missing ${name}`);
});

const RETIRED = ['auto-chess'];

test('retired games are not listed', () => {
  const ids = catalog.games.map((g) => g.id);
  for (const id of RETIRED) assert.ok(!ids.includes(id), `${id} should be retired`);
});

test('game ids are unique and categories are known', () => {
  const ids = catalog.games.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const game of catalog.games) {
    for (const c of game.categories) assert.ok(catalog.categories.includes(c), `${game.id}: ${c}`);
  }
});

test('games are grouped by section in display order, with featured first and beta last', () => {
  const order = catalog.sections.map((s) => s.id);
  assert.deepEqual(order, ['featured', 'more', 'classic', 'beta']);
  const positions = catalog.games.map((g) => order.indexOf(g.section));
  assert.ok(positions.every((p) => p >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  for (const id of ['chess', 'reversi', 'blackjack', 'memory']) assert.equal(catalog.games.find((g) => g.id === id).section, 'classic', id);
});

const EXTERNAL_HOSTS = ['pixel-badminton.web.app', 'yanchen184.github.io'];
const isExternal = (url) => EXTERNAL_HOSTS.includes(new URL(url).hostname);

test('only live games have a url, and it is https on yanchen.app or a known external host', () => {
  for (const game of catalog.games) {
    assert.ok(['live', 'preparing'].includes(game.status), game.id);
    if (game.status === 'live' && isExternal(game.url)) assert.equal(new URL(game.url).protocol, 'https:', game.id);
    else if (game.status === 'live') assert.match(game.url, /^https:\/\/[a-z0-9-]+\.yanchen\.app\/$/, game.id);
    else assert.equal(game.url, undefined, `${game.id} is not live but has a url`);
  }
});

test('game origins are exact https yanchen.app origins and never shared between games', () => {
  const seen = new Map();
  for (const game of catalog.games) {
    for (const origin of game.origins ?? []) {
      const url = new URL(origin);
      assert.equal(url.origin, origin, `${game.id}: ${origin} is not a bare origin`);
      assert.equal(url.protocol, 'https:', `${game.id}: ${origin}`);
      assert.match(url.hostname, /^[a-z0-9-]+\.yanchen\.app$/, `${game.id}: ${origin}`);
      assert.notEqual(url.hostname, 'game.yanchen.app', `${game.id}: lobby origin`);
      assert.ok(!seen.has(origin), `${origin} used by ${seen.get(origin)} and ${game.id}`);
      seen.set(origin, game.id);
    }
    if (game.url && isExternal(game.url)) assert.equal(game.origins, undefined, `${game.id}: external hosts get no lobby origin`);
    else if (game.url) assert.ok(game.origins?.includes(new URL(game.url).origin), `${game.id}: url origin missing from origins`);
  }
});

test('every referenced illustration exists', () => {
  for (const game of catalog.games) {
    if (game.image) assert.ok(existsSync(new URL(`../public/${game.image}`, import.meta.url)), `${game.id}: ${game.image}`);
  }
});

test('every game has a complete introduction', () => {
  for (const g of catalog.games) {
    for (const field of ['name', 'players', 'summary', 'gameplay', 'statusNote']) assert.ok(g[field]?.length > 0, `${g.id}.${field}`);
    assert.ok(g.features.length > 0, `${g.id}.features`);
  }
});
