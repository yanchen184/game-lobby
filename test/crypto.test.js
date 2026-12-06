import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, generateSigningKey, signJwt, verifyJwt, randomToken, sha256Hex, base64url, fromBase64url } from '../src/crypto.js';

test('password hash verifies only the original password', async () => {
  const stored = await hashPassword('correct horse');
  assert.match(stored, /^pbkdf2-sha256\$100000\$/);
  assert.equal(await verifyPassword('correct horse', stored), true);
  assert.equal(await verifyPassword('wrong horse', stored), false);
  assert.notEqual(await hashPassword('correct horse'), stored);
});

test('base64url round-trips bytes', () => {
  const bytes = new Uint8Array([0, 255, 62, 63, 128]);
  assert.deepEqual(fromBase64url(base64url(bytes)), bytes);
});

test('randomToken is unique and sha256Hex is 64 hex chars', async () => {
  assert.notEqual(randomToken(), randomToken());
  assert.match(await sha256Hex('abc'), /^[0-9a-f]{64}$/);
});

test('signed ticket verifies with the public key and fails when tampered', async () => {
  const key = await generateSigningKey();
  assert.equal(key.publicJwk.alg, 'ES256');
  assert.equal(key.publicJwk.d, undefined);
  const token = await signJwt({ sub: 'u1', aud: 'j7' }, key.privateJwk, key.kid);
  const payload = await verifyJwt(token, key.publicJwk);
  assert.equal(payload.sub, 'u1');
  const [h, p, s] = token.split('.');
  const forged = base64url(new TextEncoder().encode(JSON.stringify({ sub: 'admin', aud: 'j7' })));
  assert.equal(await verifyJwt(`${h}.${forged}.${s}`, key.publicJwk).catch(() => null), null);
  const other = await generateSigningKey();
  assert.equal(await verifyJwt(token, other.publicJwk).catch(() => null), null);
});
