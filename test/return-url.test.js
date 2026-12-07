import test from 'node:test';
import assert from 'node:assert/strict';
import { safeReturnTarget } from '../public/return-url.js';

const LOBBY = 'https://game.yanchen.app';
const HOME = `${LOBBY}/`;
const GAMES = new Set(['https://j7.yanchen.app', 'https://ws.yanchen.app']);
const target = (value) => safeReturnTarget(value, LOBBY, GAMES);

test('double slash after the lobby origin stays on the lobby', () => {
  assert.equal(target('https://game.yanchen.app//evil.example/pwn'), 'https://game.yanchen.app//evil.example/pwn');
  assert.equal(new URL(target('https://game.yanchen.app//evil.example/pwn')).origin, LOBBY);
  assert.equal(new URL(target('https://game.yanchen.app///evil.example')).origin, LOBBY);
  assert.equal(new URL(target('https://game.yanchen.app/\\evil.example/pwn')).origin, LOBBY);
  assert.equal(new URL(target('https://game.yanchen.app/\\/evil.example/pwn')).origin, LOBBY);
});

test('protocol-relative and backslash forms that leave the lobby fall back home', () => {
  for (const value of ['//evil.example/pwn', '///evil.example', '/\\evil.example', '\\\\evil.example', '\\/evil.example', '/\t/evil.example', ' //evil.example', '/\n/evil.example']) {
    assert.equal(target(value), HOME, JSON.stringify(value));
  }
});

test('every result is absolute, so the browser cannot reinterpret it', () => {
  const values = ['/#games', 'https://game.yanchen.app//evil.example', '/%2F%2Fevil.example', 'https://j7.yanchen.app/play', '//evil.example', ''];
  for (const value of values) {
    const result = target(value);
    assert.match(result, /^https:\/\/[^/]/, JSON.stringify(value));
    assert.equal(new URL(result).href, result);
  }
});

test('percent-encoded slashes stay as lobby paths', () => {
  assert.equal(target('/%2F%2Fevil.example/pwn'), `${LOBBY}/%2F%2Fevil.example/pwn`);
  assert.equal(target('/%5Cevil.example/pwn'), `${LOBBY}/%5Cevil.example/pwn`);
  assert.equal(target('%2F%2Fevil.example'), `${LOBBY}/%2F%2Fevil.example`);
});

test('non-https schemes and downgrades fall back home', () => {
  for (const value of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<p>x</p>', 'vbscript:x', 'file:///etc/passwd', 'blob:https://j7.yanchen.app/uuid', 'http://j7.yanchen.app/', 'ws://j7.yanchen.app/', 'http://game.yanchen.app/']) {
    assert.equal(target(value), HOME, JSON.stringify(value));
  }
});

test('unregistered or look-alike hosts fall back home', () => {
  for (const value of ['https://evil.example/', 'https://html.yanchen.app/x/', 'https://yanchen.app/', 'https://j7.yanchen.app.evil.example/', 'https://j7.yanchen.app@evil.example/', 'https://evil.example\\@j7.yanchen.app/', 'https://j7.yanchen.app:8443/', 'https://xn--j7-yanchen-app.example/']) {
    assert.equal(target(value), HOME, JSON.stringify(value));
  }
});

test('legitimate lobby and registered game targets are kept', () => {
  assert.equal(target('/#games'), `${LOBBY}/#games`);
  assert.equal(target('/?from=j7#games'), `${LOBBY}/?from=j7#games`);
  assert.equal(target('https://game.yanchen.app/login.html?mode=register'), `${LOBBY}/login.html?mode=register`);
  assert.equal(target('https://j7.yanchen.app/play?room=1#seat'), 'https://j7.yanchen.app/play?room=1#seat');
  assert.equal(target('https://J7.YANCHEN.APP/'), 'https://j7.yanchen.app/');
  assert.equal(target('https://ws.yanchen.app'), 'https://ws.yanchen.app/');
});

test('missing or malformed input falls back home', () => {
  for (const value of [null, undefined, '', 42, 'https://', 'https://[bad']) {
    assert.equal(target(value), HOME, String(value));
  }
});

test('a localhost lobby keeps its own origin and still rejects double slashes', () => {
  const local = 'http://localhost:8787';
  assert.equal(safeReturnTarget('/#games', local, GAMES), `${local}/#games`);
  assert.equal(new URL(safeReturnTarget(`${local}//evil.example/pwn`, local, GAMES)).origin, local);
  assert.equal(safeReturnTarget('http://localhost:5173/', local, GAMES), `${local}/`);
});
