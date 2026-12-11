import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { startServer } from './helpers.js';
import { APP_SCHEME, challengeOf, createHandoffs } from '../appAuth.js';

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const idToken = (claims) => `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}.imza`;
const verifierNew = () => randomBytes(32).toString('base64url');

function fakeGoogle() {
  const state = {};
  const fetchImpl = async (url, init) => {
    const form = new URLSearchParams(init.body);
    if (createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') !== state.challenge) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    const now = Math.floor(Date.now() / 1000);
    return Response.json({ id_token: idToken({ iss: 'https://accounts.google.com', aud: CLIENT_ID, exp: now + 300, iat: now, sub: 'g-app-1', email: 'uygulama@gmail.com', email_verified: true, name: 'Uygulama Kişisi', nonce: state.nonce }) });
  };
  return { state, fetchImpl };
}

/** Uygulamadan başlat → Google dönüşü → uygulama adresi */
async function appLogin(srv, g, verifier, { terms = true } = {}) {
  const start = await fetch(`${srv.url}/api/auth/google?${terms ? 'terms=1&' : ''}app=1&cc=${challengeOf(verifier)}`, { redirect: 'manual' });
  const loc = new URL(start.headers.get('location'));
  g.state.challenge = loc.searchParams.get('code_challenge');
  g.state.nonce = loc.searchParams.get('nonce');
  const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0];
  const cb = await fetch(`${srv.url}/api/auth/google/callback?${new URLSearchParams({ state: loc.searchParams.get('state'), code: 'iyi-kod' })}`, { redirect: 'manual', headers: { Cookie: cookie } });
  return { status: cb.status, location: cb.headers.get('location'), setCookie: cb.headers.get('set-cookie') ?? '' };
}

const exchange = (srv, body) => fetch(`${srv.url}/api/auth/google/app-exchange`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('uygulama girişi: tarayıcıda oturum açılmaz, uygulamaya belgeyle dönülür; belge yalnızca doğru verifier ile bozdurulur', async () => {
  const g = fakeGoogle();
  const srv = await startServer({ google: { clientId: CLIENT_ID, clientSecret: 's', redirectUri: 'https://x.example/api/auth/google/callback', fetchImpl: g.fetchImpl } });
  try {
    const verifier = verifierNew();
    const r = await appLogin(srv, g, verifier);
    assert.equal(r.status, 302);
    assert.ok(r.location.startsWith(`${APP_SCHEME}://auth?`), r.location);
    assert.ok(!/tn_device=/.test(r.setCookie), 'tarayıcıya oturum çerezi yazılmaz');
    const back = new URL(r.location);
    assert.equal(back.searchParams.get('new'), '1');
    const h = back.searchParams.get('h');

    // Belgeyi ele geçiren ama verifier'ı bilmeyen kullanamaz
    assert.equal((await exchange(srv, { h, verifier: verifierNew() })).status, 400);
    assert.equal((await exchange(srv, { h })).status, 400);
    // Doğru verifier: uygulamanın WebView'ine güvenilir cihaz çerezi
    const ok = await exchange(srv, { h, verifier });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { ok: true, created: true });
    const device = (ok.headers.get('set-cookie') ?? '').match(/tn_device=([^;]+)/)?.[1];
    assert.ok(device);
    const refreshed = await fetch(`${srv.url}/api/auth/refresh`, { method: 'POST', headers: { Cookie: `tn_device=${device}` } });
    assert.equal((await refreshed.json()).user.displayName, 'Uygulama Kişisi');
    // Tek kullanımlık
    assert.equal((await exchange(srv, { h, verifier })).status, 400);
  } finally {
    srv.close();
  }
});

test('uygulama girişi: hata uygulamaya hata koduyla döner; geçersiz challenge normal web akışına düşer', async () => {
  const g = fakeGoogle();
  const srv = await startServer({ google: { clientId: CLIENT_ID, clientSecret: 's', redirectUri: 'https://x.example/api/auth/google/callback', fetchImpl: g.fetchImpl } });
  try {
    // Şartlar kabul edilmeden yeni hesap: uygulamaya terms_required
    const r = await appLogin(srv, g, verifierNew(), { terms: false });
    assert.equal(r.location, `${APP_SCHEME}://auth?error=terms_required`);
    // cc biçimi bozuk: uygulama akışı sayılmaz (web dönüşü)
    const start = await fetch(`${srv.url}/api/auth/google?app=1&cc=kisa`, { redirect: 'manual' });
    const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0];
    const loc = new URL(start.headers.get('location'));
    const cb = await fetch(`${srv.url}/api/auth/google/callback?state=${loc.searchParams.get('state')}&error=access_denied`, { redirect: 'manual', headers: { Cookie: cookie } });
    assert.equal(cb.headers.get('location'), '/?auth_error=cancelled');
  } finally {
    srv.close();
  }
  const off = await startServer();
  try {
    const res = await fetch(`${off.url}/api/auth/google?app=1&cc=${challengeOf(verifierNew())}`, { redirect: 'manual' });
    assert.equal(res.headers.get('location'), `${APP_SCHEME}://auth?error=google_disabled`);
  } finally {
    off.close();
  }
});

test('devir belgesi: imza, süre ve biçim denetimi', () => {
  let t = 1_000_000;
  const hs = createHandoffs('gizli', { now: () => t });
  const v = verifierNew();
  const h = hs.issue({ userId: 7, challenge: challengeOf(v) });
  assert.equal(createHandoffs('baska-anahtar').redeem(h, v), null, 'başka anahtarla imzalı değil');
  const [p, s] = h.split('.');
  const tampered = `${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), u: 1 })).toString('base64url')}.${s}`;
  assert.equal(hs.redeem(tampered, v), null, 'kullanıcı değiştirilemez');
  t += 3 * 60 * 1000;
  assert.equal(hs.redeem(h, v), null, 'süresi doldu');
  t = 1_000_000;
  assert.deepEqual(hs.redeem(h, v), { userId: 7, created: false });
  for (const bad of [null, 5, 'x'.repeat(2000)]) assert.equal(hs.redeem(bad, v), null);
  assert.equal(hs.redeem(h, 'kısa'), null);
});
