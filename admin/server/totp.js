/**
 * Google Authenticator uyumlu tek kullanımlık kod (TOTP, RFC 6238: HMAC-SHA1, 30 sn, 6 hane) ve gizli anahtarın
 * şifrelenmesi (AES-256-GCM; anahtar ADMIN_SECRET_KEY'den türetilir — veritabanında düz metin TOTP anahtarı durmaz).
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const STEP_S = 30;
export const DIGITS = 6;

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error('Geçersiz base32');
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 20 baytlık rastgele gizli anahtar (base32) */
export const generateSecret = () => base32Encode(randomBytes(20));

/** Belirli bir zaman adımı için kod */
export function totpAt(secret, step, digits = DIGITS) {
  const key = typeof secret === 'string' ? base32Decode(secret) : secret;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', key).update(msg).digest();
  const off = h[h.length - 1] & 15;
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export const stepOf = (nowMs) => Math.floor(nowMs / 1000 / STEP_S);

/**
 * Kodu doğrular: şimdiki adım ve ±window komşu adımlar (telefon saati 30 sn kaymış olabilir). Eşleşen adımı döner,
 * eşleşmezse null. afterStep: bu adım ve öncesi kabul edilmez (aynı kod ikinci kez kullanılamaz).
 */
export function verifyTotp(secret, code, { now = Date.now(), window = 1, afterStep = -1 } = {}) {
  const c = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const cur = stepOf(now);
  for (let d = -window; d <= window; d++) {
    const step = cur + d;
    if (step <= afterStep) continue;
    if (timingSafeEqual(Buffer.from(totpAt(secret, step)), Buffer.from(c))) return step;
  }
  return null;
}

/** Authenticator uygulamasının okuduğu QR içeriği */
export const otpauthUrl = (secret, { issuer = 'Tuvaletim Nerede', account = 'Yönetim Paneli' } = {}) =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?${new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: String(DIGITS), period: String(STEP_S) })}`;

// ---------------------------------------------------------------- şifreleme

const keyFrom = (adminKey) => createHash('sha256').update(`tn-admin-totp-v1:${adminKey}`).digest();

/** Metni ADMIN_SECRET_KEY'den türetilen anahtarla şifreler: iv.tag.veri (base64url) */
export function encryptSecret(text, adminKey) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyFrom(adminKey), iv);
  const data = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

/** Çözer; anahtar farklıysa ya da veri bozuksa null */
export function decryptSecret(blob, adminKey) {
  try {
    const [iv, tag, data] = String(blob).split('.').map((s) => Buffer.from(s, 'base64url'));
    if (!iv?.length || !tag?.length || !data) return null;
    const d = createDecipheriv('aes-256-gcm', keyFrom(adminKey), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
