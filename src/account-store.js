import { DurableObject } from 'cloudflare:workers';
import { generateSigningKey, hashPassword, randomToken, sha256Hex, signJwt, verifyPassword } from './crypto.js';
import { ValidationError, checkPassword, normalizeEmail, normalizeName } from './validate.js';

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const TICKET_TTL_SECONDS = 5 * 60;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;
const REGISTER_WINDOW_MS = 60 * 60 * 1000;
const REGISTER_MAX_PER_CLIENT = 10;
const RECENT_PLAYS_LIMIT = 6;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS auth_attempts (
  kind TEXT NOT NULL,
  subject TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_attempts_lookup ON auth_attempts(kind, subject, at);
CREATE TABLE IF NOT EXISTS plays (
  user_id TEXT NOT NULL REFERENCES users(id),
  game_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_id)
);
CREATE TABLE IF NOT EXISTS signing_keys (
  kid TEXT PRIMARY KEY,
  private_jwk TEXT NOT NULL,
  public_jwk TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`;

export class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

function publicUser(row) {
  return { id: row.id, email: row.email, name: row.name };
}

/** Single instance that owns every account, session and signing key. */
export class AccountStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
  }

  one(query, ...params) {
    return this.sql.exec(query, ...params).toArray()[0] ?? null;
  }

  countAttempts(kind, subject, windowMs) {
    const since = Date.now() - windowMs;
    this.sql.exec('DELETE FROM auth_attempts WHERE at < ?', Date.now() - REGISTER_WINDOW_MS);
    return this.one('SELECT COUNT(*) AS n FROM auth_attempts WHERE kind = ? AND subject = ? AND at >= ?', kind, subject, since).n;
  }

  recordAttempt(kind, subject) {
    this.sql.exec('INSERT INTO auth_attempts (kind, subject, at) VALUES (?, ?, ?)', kind, subject, Date.now());
  }

  async createSession(userId) {
    const token = randomToken();
    const now = Date.now();
    this.sql.exec(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      await sha256Hex(token),
      userId,
      now,
      now + SESSION_TTL_SECONDS * 1000,
    );
    return token;
  }

  async userForToken(token) {
    if (!token) return null;
    const row = this.one(
      `SELECT u.id, u.email, u.name, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
      await sha256Hex(token),
    );
    if (!row) return null;
    if (row.expires_at <= Date.now()) {
      this.sql.exec('DELETE FROM sessions WHERE token_hash = ?', await sha256Hex(token));
      return null;
    }
    return row;
  }

  async register(input, clientId) {
    try {
      const email = normalizeEmail(input.email);
      const name = normalizeName(input.name);
      const password = checkPassword(input.password);
      if (this.countAttempts('register', clientId, REGISTER_WINDOW_MS) >= REGISTER_MAX_PER_CLIENT) {
        throw new AuthError(429, '註冊次數過多，請稍後再試。');
      }
      this.recordAttempt('register', clientId);
      if (this.one('SELECT id FROM users WHERE email = ?', email)) {
        throw new AuthError(409, '這個電子郵件已經註冊，請直接登入。');
      }
      const user = { id: crypto.randomUUID(), email, name };
      this.sql.exec(
        'INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
        user.id,
        email,
        name,
        await hashPassword(password),
        Date.now(),
      );
      return { ok: true, user, token: await this.createSession(user.id) };
    } catch (error) {
      return failure(error);
    }
  }

  async login(input) {
    try {
      const email = normalizeEmail(input.email);
      const password = String(input.password ?? '');
      if (this.countAttempts('login', email, LOGIN_WINDOW_MS) >= LOGIN_MAX_FAILURES) {
        throw new AuthError(429, '登入失敗次數過多，請 15 分鐘後再試。');
      }
      const row = this.one('SELECT id, email, name, password_hash FROM users WHERE email = ?', email);
      const valid = row
        ? await verifyPassword(password, row.password_hash)
        : (await hashPassword(password), false);
      if (!valid) {
        this.recordAttempt('login', email);
        throw new AuthError(401, '電子郵件或密碼不正確。');
      }
      this.sql.exec("DELETE FROM auth_attempts WHERE kind = 'login' AND subject = ?", email);
      return { ok: true, user: publicUser(row), token: await this.createSession(row.id) };
    } catch (error) {
      return failure(error);
    }
  }

  async session(token) {
    const row = await this.userForToken(token);
    if (!row) return { ok: true, user: null };
    const plays = this.sql
      .exec('SELECT game_id AS gameId, at FROM plays WHERE user_id = ? ORDER BY at DESC LIMIT ?', row.id, RECENT_PLAYS_LIMIT)
      .toArray();
    return { ok: true, user: publicUser(row), recentPlays: plays, expiresAt: row.expires_at };
  }

  async logout(token) {
    if (token) this.sql.exec('DELETE FROM sessions WHERE token_hash = ?', await sha256Hex(token));
    return { ok: true };
  }

  async recordPlay(token, gameId) {
    const row = await this.userForToken(token);
    if (!row) return failure(new AuthError(401, '請先登入。'));
    this.sql.exec(
      'INSERT INTO plays (user_id, game_id, at) VALUES (?, ?, ?) ON CONFLICT(user_id, game_id) DO UPDATE SET at = excluded.at',
      row.id,
      gameId,
      Date.now(),
    );
    return { ok: true };
  }

  async signingKey() {
    const row = this.one('SELECT kid, private_jwk, public_jwk FROM signing_keys ORDER BY created_at DESC LIMIT 1');
    if (row) return { kid: row.kid, privateJwk: JSON.parse(row.private_jwk), publicJwk: JSON.parse(row.public_jwk) };
    const key = await generateSigningKey();
    this.sql.exec(
      'INSERT INTO signing_keys (kid, private_jwk, public_jwk, created_at) VALUES (?, ?, ?, ?)',
      key.kid,
      JSON.stringify(key.privateJwk),
      JSON.stringify(key.publicJwk),
      Date.now(),
    );
    return key;
  }

  async ticket(token, audience, issuer) {
    const row = await this.userForToken(token);
    if (!row) return failure(new AuthError(401, '請先登入。'));
    const key = await this.signingKey();
    const now = Math.floor(Date.now() / 1000);
    const payload = { iss: issuer, sub: row.id, aud: audience, jti: crypto.randomUUID(), name: row.name, email: row.email, iat: now, exp: now + TICKET_TTL_SECONDS };
    return { ok: true, ticket: await signJwt(payload, key.privateJwk, key.kid), expiresIn: TICKET_TTL_SECONDS };
  }

  async jwks() {
    const keys = this.sql.exec('SELECT public_jwk FROM signing_keys ORDER BY created_at DESC').toArray();
    if (keys.length === 0) return { keys: [(await this.signingKey()).publicJwk] };
    return { keys: keys.map((k) => JSON.parse(k.public_jwk)) };
  }
}

function failure(error) {
  if (error instanceof ValidationError) return { ok: false, status: 400, error: error.message };
  if (error instanceof AuthError) return { ok: false, status: error.status, error: error.message };
  console.error('account-store failure', error);
  return { ok: false, status: 500, error: '系統暫時無法處理，請稍後再試。' };
}
