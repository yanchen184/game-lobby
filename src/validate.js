const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const NAME_MAX = 20;

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

export function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new ValidationError('請輸入有效的電子郵件。');
  }
  return email;
}

export function checkPassword(value) {
  const password = String(value ?? '');
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    throw new ValidationError(`密碼長度需為 ${PASSWORD_MIN}–${PASSWORD_MAX} 個字元。`);
  }
  return password;
}

export function normalizeName(value) {
  const name = String(value ?? '').trim();
  if (!name || [...name].length > NAME_MAX || CONTROL_CHARS.test(name)) {
    throw new ValidationError(`暱稱需為 1–${NAME_MAX} 個字。`);
  }
  return name;
}

function isLocalHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function parseOrigin(origin) {
  if (!origin) return null;
  try {
    const url = new URL(origin);
    return url.origin === origin ? url : null;
  } catch {
    return null;
  }
}

function isLocalPair(origin, serviceHost) {
  const url = parseOrigin(origin);
  return Boolean(url) && url.protocol === 'http:' && isLocalHost(url.hostname) && isLocalHost(serviceHost);
}

/**
 * Origin rules built from the catalog. Each game lists the exact origins its pages run on;
 * only those origins may read the session cross-origin, and only a game's own origins may get its ticket.
 * http://localhost and http://127.0.0.1 are allowed only when the lobby itself runs on localhost.
 */
export function createOriginPolicy(games) {
  const byGame = new Map(games.map((game) => [game.id, new Set(game.origins ?? [])]));
  const all = new Set([...byGame.values()].flatMap((origins) => [...origins]));
  return {
    isAllowedOrigin(origin, serviceHost) {
      return all.has(origin) || isLocalPair(origin, serviceHost);
    },
    mayRequestTicket(origin, gameId, serviceHost) {
      return Boolean(byGame.get(gameId)?.has(origin)) || isLocalPair(origin, serviceHost);
    },
  };
}

/** Returns a safe redirect target, or '/' when the requested one is not a registered game origin. */
export function safeReturnUrl(value, serviceOrigin, policy) {
  if (!value) return '/';
  const service = new URL(serviceOrigin);
  let url;
  try {
    url = new URL(value, service);
  } catch {
    return '/';
  }
  if (url.origin === service.origin) return `${url.pathname}${url.search}${url.hash}`;
  return url.protocol === 'https:' && policy.isAllowedOrigin(url.origin, service.hostname) ? url.href : '/';
}
