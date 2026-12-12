import { test } from 'node:test';
import assert from 'node:assert/strict';
import { base32Decode, base32Encode, decryptSecret, encryptSecret, generateSecret, otpauthUrl, stepOf, totpAt, verifyTotp } from '../server/totp.js';

// RFC 6238 Ek B: SHA1, anahtar "12345678901234567890"; 8 haneli kodların son 6 hanesi
const RFC_KEY = Buffer.from('12345678901234567890');
const RFC = [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037']];

test('TOTP: RFC 6238 test değerleri', () => {
  for (const [t, code] of RFC) assert.equal(totpAt(RFC_KEY, Math.floor(t / 30)), code, String(t));
});

test('base32: gidiş-dönüş; Authenticator biçimi (boşluk/küçük harf kabul)', () => {
  assert.equal(base32Encode(RFC_KEY), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.deepEqual(base32Decode('gezd gnbv gy3t qojq gezd gnbv gy3t qojq'), RFC_KEY);
  const s = generateSecret();
  assert.match(s, /^[A-Z2-7]{32}$/);
  assert.equal(base32Decode(s).length, 20);
});

test('doğrulama: ±30 sn saat kayması kabul, daha fazlası değil; kullanılan kod tekrar kullanılamaz; biçim', () => {
  const secret = generateSecret();
  const now = 1_800_000_000_000;
  const cur = stepOf(now);
  assert.equal(verifyTotp(secret, totpAt(secret, cur), { now }), cur);
  assert.equal(verifyTotp(secret, totpAt(secret, cur - 1), { now }), cur - 1);
  assert.equal(verifyTotp(secret, totpAt(secret, cur + 1), { now }), cur + 1);
  assert.equal(verifyTotp(secret, totpAt(secret, cur - 2), { now }), null);
  assert.equal(verifyTotp(secret, totpAt(secret, cur), { now, afterStep: cur }), null, 'aynı kod ikinci kez');
  for (const bad of ['', '12345', '1234567', 'abcdef', null]) assert.equal(verifyTotp(secret, bad, { now }), null);
  assert.equal(verifyTotp(secret, ` ${totpAt(secret, cur).slice(0, 3)} ${totpAt(secret, cur).slice(3)} `, { now }), cur, 'boşluklu yazım');
});

test('QR içeriği ve gizli anahtar şifrelemesi', () => {
  const url = new URL(otpauthUrl('ABCDEFGH'));
  assert.equal(url.protocol, 'otpauth:');
  assert.equal(url.searchParams.get('secret'), 'ABCDEFGH');
  assert.equal(url.searchParams.get('issuer'), 'Tuvaletim Nerede');
  const blob = encryptSecret('GIZLI', 'yonetici-anahtari-1234567890');
  assert.ok(!blob.includes('GIZLI'));
  assert.equal(decryptSecret(blob, 'yonetici-anahtari-1234567890'), 'GIZLI');
  assert.equal(decryptSecret(blob, 'baska-anahtar-1234567890'), null, 'anahtar değişince çözülemez');
  assert.equal(decryptSecret('bozuk', 'x'), null);
});
