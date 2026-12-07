import { createPublicKey, createVerify } from 'node:crypto';

/** Verifies an ES256 lobby ticket against the JWKS and returns its payload. */
export function verifyTicket(ticket, jwks) {
  const [h, p, s] = ticket.split('.');
  const header = JSON.parse(Buffer.from(h, 'base64url'));
  const jwk = jwks.keys.find((k) => k.kid === header.kid);
  if (!jwk) return { ok: false, payload: null };
  const verifier = createVerify('SHA256');
  verifier.update(`${h}.${p}`);
  const ok = verifier.verify({ key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
  return { ok, payload: JSON.parse(Buffer.from(p, 'base64url')) };
}
