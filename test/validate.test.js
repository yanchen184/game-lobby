import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEmail, checkPassword, normalizeName, createOriginPolicy, safeReturnUrl, ValidationError } from '../src/validate.js';

const policy = createOriginPolicy([
  { id: 'j7', origins: ['https://j7.yanchen.app'] },
  { id: 'cheaty-mages', origins: ['https://ws.yanchen.app'] },
  { id: 'love-letter' },
]);

test('normalizeEmail trims and lowercases', () => {
  assert.equal(normalizeEmail('  Player@Example.COM '), 'player@example.com');
  assert.throws(() => normalizeEmail('not-an-email'), ValidationError);
  assert.throws(() => normalizeEmail(''), ValidationError);
});

test('checkPassword enforces 8–128 characters', () => {
  assert.throws(() => checkPassword('short'), ValidationError);
  assert.equal(checkPassword('long enough'), 'long enough');
  assert.throws(() => checkPassword('x'.repeat(129)), ValidationError);
});

test('normalizeName rejects empty, long and control characters', () => {
  assert.equal(normalizeName(' 小明 '), '小明');
  assert.throws(() => normalizeName('   '), ValidationError);
  assert.throws(() => normalizeName('a'.repeat(21)), ValidationError);
  assert.throws(() => normalizeName('a\nb'), ValidationError);
});

test('isAllowedOrigin accepts only registered game origins in production', () => {
  const host = 'game.yanchen.app';
  assert.equal(policy.isAllowedOrigin('https://j7.yanchen.app', host), true);
  assert.equal(policy.isAllowedOrigin('https://ws.yanchen.app', host), true);
  for (const origin of [
    'https://html.yanchen.app',
    'https://evil.yanchen.app',
    'https://yanchen.app',
    'http://j7.yanchen.app',
    'https://j7.yanchen.app/',
    'https://j7.yanchen.app:8443',
    'https://yanchen.app.evil.com',
    'https://evilyanchen.app',
    'http://localhost:5173',
    'null',
    '',
    null,
  ]) {
    assert.equal(policy.isAllowedOrigin(origin, host), false, String(origin));
  }
});

test('isAllowedOrigin allows http localhost only when the service runs locally', () => {
  assert.equal(policy.isAllowedOrigin('http://localhost:5173', 'localhost'), true);
  assert.equal(policy.isAllowedOrigin('http://127.0.0.1:8787', '127.0.0.1'), true);
  assert.equal(policy.isAllowedOrigin('https://html.yanchen.app', 'localhost'), false);
});

test('mayRequestTicket only lets a game origin request its own audience', () => {
  const host = 'game.yanchen.app';
  assert.equal(policy.mayRequestTicket('https://j7.yanchen.app', 'j7', host), true);
  assert.equal(policy.mayRequestTicket('https://ws.yanchen.app', 'cheaty-mages', host), true);
  assert.equal(policy.mayRequestTicket('https://ws.yanchen.app', 'j7', host), false);
  assert.equal(policy.mayRequestTicket('https://html.yanchen.app', 'j7', host), false);
  assert.equal(policy.mayRequestTicket('https://love.yanchen.app', 'love-letter', host), false);
  assert.equal(policy.mayRequestTicket('https://j7.yanchen.app', 'unknown', host), false);
  assert.equal(policy.mayRequestTicket(null, 'j7', host), false);
  assert.equal(policy.mayRequestTicket('http://localhost:5298', 'love-letter', 'localhost'), true);
});

test('safeReturnUrl keeps same-origin paths and registered games, rejects others', () => {
  const origin = 'https://game.yanchen.app';
  assert.equal(safeReturnUrl('/#games', origin, policy), '/#games');
  assert.equal(safeReturnUrl('https://j7.yanchen.app/play', origin, policy), 'https://j7.yanchen.app/play');
  assert.equal(safeReturnUrl('https://html.yanchen.app/x/', origin, policy), '/');
  assert.equal(safeReturnUrl('https://evil.com/', origin, policy), '/');
  assert.equal(safeReturnUrl('//evil.com/x', origin, policy), '/');
  assert.equal(safeReturnUrl('javascript:alert(1)', origin, policy), '/');
  assert.equal(safeReturnUrl('', origin, policy), '/');
});
