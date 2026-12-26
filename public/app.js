const state = { games: [], categories: [], sections: [], user: null, recentPlays: [], query: '', category: '全部', liveOnly: false };
const $ = (id) => document.getElementById(id);

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

async function api(path, options = {}) {
  const response = await fetch(path, { credentials: 'same-origin', ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `請求失敗（${response.status}）`);
  return body;
}

function statusChip(game) {
  const live = game.status === 'live';
  return el('span', { class: `status ${live ? 'status-live' : 'status-preparing'}` }, [icon(live ? 'check' : 'gear'), live ? '可遊玩' : '整備中']);
}

function media(game, alt) {
  const wrap = document.createDocumentFragment();
  const placeholder = el('span', { class: 'placeholder' }, [game.name, el('small', { text: '插畫製作中' })]);
  if (!game.image) return placeholder;
  const img = el('img', { src: game.image, alt, loading: 'lazy', decoding: 'async' });
  img.addEventListener('error', () => img.replaceWith(placeholder), { once: true });
  wrap.append(img);
  return wrap;
}

function playButton(game, extraClass = '') {
  if (game.status !== 'live') {
    return el('button', { class: `btn-play is-disabled ${extraClass}`, type: 'button', text: '查看進度', onclick: () => openDetail(game) });
  }
  return el('a', { class: `btn-play ${extraClass}`, href: game.url, target: '_blank', rel: 'noopener', 'data-game': game.id, onclick: () => recordPlay(game.id) }, [icon('play'), '開始遊戲']);
}

function card(game) {
  return el('article', { class: 'card', 'data-id': game.id }, [
    el('button', { class: 'card-media', type: 'button', 'aria-label': `查看 ${game.name} 介紹`, onclick: () => openDetail(game) }, [media(game, ''), statusChip(game)]),
    el('div', { class: 'card-body' }, [
      el('h3', { class: 'card-title' }, el('button', { type: 'button', text: game.name, onclick: () => openDetail(game) })),
      el('div', { class: 'card-actions' }, playButton(game)),
      el('p', { class: 'card-players', text: game.players }),
      el('p', { class: 'card-summary', text: game.summary }),
    ]),
  ]);
}

function matches(game) {
  if (state.liveOnly && game.status !== 'live') return false;
  if (state.category !== '全部' && !game.categories.includes(state.category)) return false;
  if (!state.query) return true;
  const haystack = [game.name, game.summary, game.gameplay, game.players, ...game.categories, ...game.features].join(' ').toLowerCase();
  return state.query.split(/\s+/).every((word) => haystack.includes(word));
}

function sectionBlock(section, games) {
  const titleId = `section-${section.id}`;
  return el('section', { class: `game-section section-${section.id}`, 'aria-labelledby': titleId }, [
    el('h2', { class: 'game-section-title', id: titleId, text: section.name }),
    el('div', { class: 'grid' }, games.map(card)),
  ]);
}

function renderGrid() {
  const visible = state.games.filter(matches);
  const blocks = state.sections
    .map((section) => ({ section, games: visible.filter((g) => g.section === section.id) }))
    .filter(({ games }) => games.length > 0);
  $('sections').replaceChildren(...blocks.map(({ section, games }) => sectionBlock(section, games)));
  $('empty').hidden = visible.length > 0;
  const live = visible.filter((g) => g.status === 'live').length;
  $('result-count').textContent = `共 ${visible.length} 款遊戲，${live} 款可遊玩`;
}

function renderChips() {
  const chips = ['全部', ...state.categories].map((name) =>
    el('button', {
      class: 'chip', type: 'button', text: name, 'aria-pressed': String(name === state.category),
      onclick: () => { state.category = name; renderChips(); renderGrid(); },
    }),
  );
  $('chips').replaceChildren(...chips);
}

function renderAccount() {
  const { user } = state;
  $('login-link').hidden = Boolean(user);
  $('account-button').hidden = !user;
  if (user) {
    $('account-name').textContent = user.name;
    $('account-email').textContent = user.email;
  } else {
    $('account-menu').hidden = true;
  }
  const byId = new Map(state.games.map((g) => [g.id, g]));
  const recent = state.recentPlays.map((p) => byId.get(p.gameId)).filter(Boolean);
  $('recent').hidden = !user || recent.length === 0;
  $('recent-list').replaceChildren(...recent.map((g) => el('li', {}, g.status === 'live'
    ? el('a', { href: g.url, target: '_blank', rel: 'noopener', text: g.name, onclick: () => recordPlay(g.id) })
    : el('span', { text: g.name }))));
}

function openDetail(game) {
  $('detail-title').textContent = game.name;
  $('detail-media').replaceChildren(media(game, `${game.name} 插畫`));
  $('detail-status').replaceChildren(statusChip(game));
  $('detail-players').textContent = game.players;
  $('detail-categories').textContent = game.categories.join('、');
  $('detail-gameplay').textContent = game.gameplay;
  $('detail-features').replaceChildren(...game.features.map((f) => el('li', { text: f })));
  $('detail-note').textContent = [game.statusNote, game.imageNote ? `插畫：${game.imageNote}` : ''].filter(Boolean).join(' ');
  const actions = [playButton(game)];
  if (game.status === 'live' && !state.user) actions.push(el('small', { text: '登入後大廳會記錄最近遊玩。' }));
  if (game.status !== 'live') actions.splice(0, 1, el('small', { text: '這款遊戲尚未開放，完成後會改為「可遊玩」。' }));
  $('detail-actions').replaceChildren(...actions);
  $('detail').showModal();
}

async function recordPlay(gameId) {
  if (!state.user) return;
  try {
    await api('/api/plays', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gameId }), keepalive: true });
    state.recentPlays = [{ gameId, at: Date.now() }, ...state.recentPlays.filter((p) => p.gameId !== gameId)];
    renderAccount();
  } catch (error) {
    console.warn('記錄遊玩失敗', error);
  }
}

async function loadSession() {
  try {
    const session = await api('/api/session');
    state.user = session.user;
    state.recentPlays = session.recentPlays ?? [];
  } catch {
    state.user = null;
    state.recentPlays = [];
  }
  renderAccount();
}

function bindEvents() {
  $('search').addEventListener('input', (event) => { state.query = event.target.value.trim().toLowerCase(); renderGrid(); });
  $('live-only').addEventListener('change', (event) => { state.liveOnly = event.target.checked; renderGrid(); });
  $('account-button').addEventListener('click', () => {
    const menu = $('account-menu');
    menu.hidden = !menu.hidden;
    $('account-button').setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('click', (event) => {
    if (!$('account').contains(event.target)) $('account-menu').hidden = true;
  });
  $('logout-button').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await loadSession();
  });
  $('detail-close').addEventListener('click', () => $('detail').close());
  $('detail').addEventListener('click', (event) => { if (event.target === $('detail')) $('detail').close(); });
  $('login-link').href = `/login.html?return=${encodeURIComponent(location.pathname + location.hash)}`;
}

async function init() {
  bindEvents();
  try {
    const catalog = await api('/api/games');
    state.games = catalog.games;
    state.categories = catalog.categories;
    state.sections = catalog.sections;
    $('checked-at').textContent = catalog.checkedAt;
  } catch (error) {
    $('result-count').textContent = `目錄載入失敗：${error.message}`;
    return;
  }
  renderChips();
  renderGrid();
  await loadSession();
}

init();
