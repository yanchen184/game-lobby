import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEmail, checkPassword, normalizeName, isAllowedOrigin, safeReturnUrl, ValidationError } from '../src/validate.js';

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

test('isAllowedOrigin accepts only https yanchen.app hosts in production', () => {
  const host = 'game.yanchen.app';
  assert.equal(isAllowedOrigin('https://j7.yanchen.app', host), true);
  assert.equal(isAllowedOrigin('https://yanchen.app', host), true);
  assert.equal(isAllowedOrigin('http://j7.yanchen.app', host), false);
  assert.equal(isAllowedOrigin('https://yanchen.app.evil.com', host), false);
  assert.equal(isAllowedOrigin('https://evilyanchen.app', host), false);
  assert.equal(isAllowedOrigin('http://localhost:5173', host), false);
  assert.equal(isAllowedOrigin(null, host), false);
});

test('isAllowedOrigin allows localhost only when the service runs locally', () => {
  assert.equal(isAllowedOrigin('http://localhost:5173', 'localhost'), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:8787', '127.0.0.1'), true);
});

test('safeReturnUrl keeps same-origin paths and trusted games, rejects others', () => {
  const origin = 'https://game.yanchen.app';
  assert.equal(safeReturnUrl('/#games', origin), '/#games');
  assert.equal(safeReturnUrl('https://j7.yanchen.app/play', origin), 'https://j7.yanchen.app/play');
  assert.equal(safeReturnUrl('https://evil.com/', origin), '/');
  assert.equal(safeReturnUrl('//evil.com/x', origin), '/');
  assert.equal(safeReturnUrl('javascript:alert(1)', origin), '/');
  assert.equal(safeReturnUrl('', origin), '/');
});
