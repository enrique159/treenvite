import { createHmac, timingSafeEqual } from 'crypto';

// A token is bound to a refresh session, so separate tabs can obtain the same
// value without invalidating each other. A rotated session gets a new token.
export function csrfForSession(sessionId: string, secret: string): string {
  return createHmac('sha256', secret)
    .update('treenvite:csrf:v1:')
    .update(sessionId)
    .digest('base64url');
}

export function validCsrf(
  token: unknown,
  sessionId: string,
  secret: string,
): boolean {
  if (typeof token !== 'string') return false;
  const expected = Buffer.from(csrfForSession(sessionId, secret));
  const actual = Buffer.from(token);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
