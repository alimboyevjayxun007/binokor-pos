import { createHash, timingSafeEqual } from 'node:crypto';

/** Constant-time string comparison (hashes first, so lengths never leak). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Checks `Authorization: Basic base64(login:key)` of the Merchant API. An empty
 * configured key rejects everything (Payme not configured). Never logs input.
 */
export function checkPaymeBasicAuth(header: string | undefined, login: string, key: string): boolean {
  if (!key || !login) return false;
  if (typeof header !== 'string') return false;
  const match = /^Basic\s+(.+)$/i.exec(header.trim());
  if (!match?.[1]) return false;
  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  if (separator < 0) return false;
  const providedLogin = decoded.slice(0, separator);
  const providedKey = decoded.slice(separator + 1);
  // Evaluate both comparisons (no short-circuit) so timing does not reveal which part was wrong.
  const loginOk = safeEqual(providedLogin, login);
  const keyOk = safeEqual(providedKey, key);
  return loginOk && keyOk;
}
