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

/** Hosts that may share the session: yanchen.app and its subdomains; localhost only when the service itself runs on localhost. */
export function isTrustedHost(hostname, serviceHost) {
  if (hostname === 'yanchen.app' || hostname.endsWith('.yanchen.app')) return true;
  return isLocalHost(serviceHost) && isLocalHost(hostname);
}

export function isAllowedOrigin(origin, serviceHost) {
  if (!origin) return false;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  const secure = url.protocol === 'https:' || (url.protocol === 'http:' && isLocalHost(url.hostname));
  return secure && isTrustedHost(url.hostname, serviceHost);
}

/** Returns a safe redirect target, or '/' when the requested one is not trusted. */
export function safeReturnUrl(value, serviceOrigin) {
  if (!value) return '/';
  const service = new URL(serviceOrigin);
  let url;
  try {
    url = new URL(value, service);
  } catch {
    return '/';
  }
  if (url.origin === service.origin) return `${url.pathname}${url.search}${url.hash}`;
  return isAllowedOrigin(url.origin, service.hostname) ? url.href : '/';
}
