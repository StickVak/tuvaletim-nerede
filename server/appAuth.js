/**
 * Android uygulamasında (Capacitor WebView) "Google ile Giriş": Google, uygulama içi WebView'de girişi engeller
 * (disallowed_useragent). Akış telefonun tarayıcısında (Custom Tab) yürür, oturum uygulamaya tek kullanımlık kodla geçer:
 *
 *   1. Uygulama rastgele `verifier` üretir, yalnızca özetini (challenge = SHA-256, base64url) tarayıcıya verir:
 *      /api/auth/google?app=1&cc=<challenge>
 *   2. Google dönüşünde sunucu oturum çerezi yazmaz; imzalı, 2 dakikalık bir devir belgesiyle uygulamaya döner:
 *      com.tuvaletimnerede.app://auth?h=<belge>
 *   3. Uygulama POST /api/auth/google/app-exchange { h, verifier } → sunucu imzayı, süreyi ve SHA-256(verifier) =
 *      challenge eşleşmesini denetler, uygulamanın WebView'ine güvenilir cihaz çerezini yazar.
 *
 * Özel URL şemasını başka bir uygulama da dinleyebilir: belgeyi ele geçiren verifier'ı bilmediği için kullanamaz (PKCE).
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const APP_SCHEME = 'com.tuvaletimnerede.app';
export const HANDOFF_TTL_MS = 2 * 60 * 1000;
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER_RE = /^[A-Za-z0-9_-]{43,128}$/;

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const digest = (s) => createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => timingSafeEqual(digest(a), digest(b));
const sign = (secret, payload) => createHmac('sha256', secret).update(`app-handoff:${payload}`).digest('base64url');

export const validChallenge = (c) => typeof c === 'string' && CHALLENGE_RE.test(c);
export const challengeOf = (verifier) => createHash('sha256').update(verifier).digest('base64url');

/** Uygulamaya dönüş adresi: com.tuvaletimnerede.app://auth?… */
export const appRedirect = (params) => `${APP_SCHEME}://auth?${new URLSearchParams(params)}`;

export function createHandoffs(secret, { now = () => Date.now() } = {}) {
  const used = new Map(); // tek kullanımlık (bu yalıtımda); başka yalıtımda yeniden kullanım da verifier ister
  return {
    issue({ userId, challenge, created = false }) {
      const payload = b64url(JSON.stringify({ u: userId, c: challenge, e: now() + HANDOFF_TTL_MS, n: created ? 1 : 0, r: b64url(randomBytes(9)) }));
      return `${payload}.${sign(secret, payload)}`;
    },
    /** Geçerliyse { userId, created }, değilse null */
    redeem(token, verifier) {
      if (typeof token !== 'string' || token.length > 1024 || typeof verifier !== 'string' || !VERIFIER_RE.test(verifier)) return null;
      const [payload, sig] = token.split('.');
      if (!payload || !sig || !safeEqual(sig, sign(secret, payload))) return null;
      let h;
      try {
        h = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      } catch {
        return null;
      }
      const t = now();
      for (const [k, exp] of used) if (exp < t) used.delete(k);
      if (typeof h.e !== 'number' || h.e < t || used.has(payload) || !Number.isInteger(h.u) || !validChallenge(h.c)) return null;
      if (!safeEqual(challengeOf(verifier), h.c)) return null;
      used.set(payload, h.e);
      return { userId: h.u, created: h.n === 1 };
    },
  };
}
