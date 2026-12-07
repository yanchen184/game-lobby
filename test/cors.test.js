import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOriginPolicy } from '../src/validate.js';
import { corsHeaders, isAllowedPost, mayIssueTicket } from '../src/cors.js';

const catalog = JSON.parse(readFileSync(new URL('../src/games.json', import.meta.url), 'utf8'));
const policy = createOriginPolicy(catalog.games);
const PROD = new URL('https://game.yanchen.app/api/ticket?aud=j7');
const LOCAL = new URL('http://localhost:8797/api/ticket?aud=love-letter');

function req(headers = {}) {
  return new Request('https://game.yanchen.app/api/session', { headers });
}

test('untrusted yanchen.app subdomains get no CORS grant', () => {
  for (const origin of ['https://html.yanchen.app', 'https://evil.yanchen.app', 'https://yanchen.app']) {
    const headers = corsHeaders(req({ Origin: origin }), PROD, policy);
    assert.equal(headers['Access-Control-Allow-Origin'], undefined, origin);
    assert.equal(headers['Access-Control-Allow-Credentials'], undefined, origin);
    assert.equal(headers.Vary, 'Origin');
  }
});

test('registered game origins get a credentialed CORS grant', () => {
  for (const origin of ['https://j7.yanchen.app', 'https://ws.yanchen.app', 'https://bike.yanchen.app', 'https://salt.yanchen.app', 'https://memory.yanchen.app']) {
    const headers = corsHeaders(req({ Origin: origin }), PROD, policy);
    assert.equal(headers['Access-Control-Allow-Origin'], origin);
    assert.equal(headers['Access-Control-Allow-Credentials'], 'true');
  }
});

test('ticket: each integrated game gets only its own audience', () => {
  const pairs = { j7: 'https://j7.yanchen.app', 'cheaty-mages': 'https://ws.yanchen.app', 'taipei-bike': 'https://bike.yanchen.app', 'sea-salt-paper': 'https://salt.yanchen.app', memory: 'https://memory.yanchen.app' };
  for (const [gameId, origin] of Object.entries(pairs)) {
    assert.equal(mayIssueTicket(req({ Origin: origin }), PROD, gameId, policy), true, gameId);
    for (const other of Object.keys(pairs).filter((id) => id !== gameId)) {
      assert.equal(mayIssueTicket(req({ Origin: origin }), PROD, other, policy), false, `${origin} -> ${other}`);
    }
  }
});

test('ticket: unauthorized subdomain and missing Origin are refused', () => {
  assert.equal(mayIssueTicket(req({ Origin: 'https://html.yanchen.app' }), PROD, 'j7', policy), false);
  assert.equal(mayIssueTicket(req({ Origin: 'https://evil.yanchen.app' }), PROD, 'j7', policy), false);
  assert.equal(mayIssueTicket(req(), PROD, 'j7', policy), false);
  assert.equal(mayIssueTicket(req({ 'Sec-Fetch-Site': 'same-site' }), PROD, 'j7', policy), false);
  assert.equal(mayIssueTicket(req({ 'Sec-Fetch-Site': 'cross-site' }), PROD, 'j7', policy), false);
});

test('ticket: the lobby itself may request any audience', () => {
  assert.equal(mayIssueTicket(req({ Origin: 'https://game.yanchen.app' }), PROD, 'j7', policy), true);
  assert.equal(mayIssueTicket(req({ 'Sec-Fetch-Site': 'same-origin' }), PROD, 'j7', policy), true);
});

test('ticket and CORS keep working for localhost dev and game CI', () => {
  assert.equal(mayIssueTicket(req({ Origin: 'http://localhost:5298' }), LOCAL, 'love-letter', policy), true);
  assert.equal(corsHeaders(req({ Origin: 'http://localhost:5298' }), LOCAL, policy)['Access-Control-Allow-Origin'], 'http://localhost:5298');
  assert.equal(mayIssueTicket(req({ Origin: 'http://localhost:5298' }), PROD, 'love-letter', policy), false);
});

test('POST requires the lobby or a registered game origin', () => {
  assert.equal(isAllowedPost(req({ Origin: 'https://game.yanchen.app' }), PROD, policy), true);
  assert.equal(isAllowedPost(req({ Origin: 'https://ws.yanchen.app' }), PROD, policy), true);
  assert.equal(isAllowedPost(req({ Origin: 'https://html.yanchen.app' }), PROD, policy), false);
  assert.equal(isAllowedPost(req(), PROD, policy), false);
});
