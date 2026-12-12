import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';
import { ANDROID_PACKAGE, admobUnitFrom, parseFingerprints } from '../android.js';

const FP = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(':');

test('parmak izleri: büyük harfe çevrilir, virgül/boşlukla ayrılır, geçersizler ve tekrarlar atlanır', () => {
  const warns = [];
  const got = parseFingerprints(` ${FP}, ${FP.toUpperCase()}\nAB:CD  yanlis`, { warn: (m) => warns.push(m) });
  assert.deepEqual(got, [FP.toUpperCase()]);
  assert.equal(warns.length, 2);
  assert.deepEqual(parseFingerprints(undefined), []);
});

test('assetlinks.json: parmak izi varsa paket adı ve izlerle, yoksa 404', async () => {
  const srv = await startServer({ androidFingerprints: parseFingerprints(FP) });
  try {
    const res = await fetch(`${srv.url}/.well-known/assetlinks.json`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);
    const [link] = await res.json();
    assert.deepEqual(link.relation, ['delegate_permission/common.handle_all_urls']);
    assert.deepEqual(link.target, { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: [FP.toUpperCase()] });
  } finally {
    srv.close();
  }
  const empty = await startServer();
  try {
    assert.equal((await fetch(`${empty.url}/.well-known/assetlinks.json`)).status, 404);
  } finally {
    empty.close();
  }
});

test('app-ads.txt: yayıncı kimliği reklam biriminden; birim yoksa 404', async () => {
  const srv = await startServer({ admobInterstitialId: 'ca-app-pub-1234567890123456/0987654321' });
  try {
    const res = await fetch(`${srv.url}/app-ads.txt`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/plain/);
    assert.equal(await res.text(), 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  } finally {
    srv.close();
  }
  const empty = await startServer();
  try {
    assert.equal((await fetch(`${empty.url}/app-ads.txt`)).status, 404);
  } finally {
    empty.close();
  }
});

test('zorunlu güncelleme: en düşük sürüm varsayılan 1; yalnızca yönetici değiştirir; herkese açık uçta görünür', async () => {
  const srv = await startServer();
  try {
    const pub = await srv.req('GET', '/api/app/version');
    assert.equal(pub.status, 200);
    assert.equal(pub.headers.get('cache-control'), 'no-store');
    assert.equal(pub.body.android.minVersion, 1);
    assert.equal(pub.body.android.package, 'com.tuvaletimnerede.app');
    assert.equal(pub.body.android.storeUrl, 'https://play.google.com/store/apps/details?id=com.tuvaletimnerede.app');

    // Anahtarsız / yanlış anahtarla değiştirilemez
    assert.equal((await srv.req('PUT', '/api/admin/app-version', { minVersion: 5 })).status, 401);
    assert.equal((await srv.admin('PUT', '/api/admin/app-version', { minVersion: 5 }, 'yanlis-anahtar-yanlis-anahtar')).status, 401);
    for (const bad of [0, -1, 1.5, '3', null, 3e9]) {
      assert.equal((await srv.admin('PUT', '/api/admin/app-version', { minVersion: bad })).status, 400, String(bad));
    }

    const set = await srv.admin('PUT', '/api/admin/app-version', { minVersion: 3 });
    assert.equal(set.status, 200);
    assert.equal(set.body.minVersion, 3);
    assert.equal((await srv.admin('GET', '/api/admin/app-version')).body.minVersion, 3);
    assert.equal((await srv.req('GET', '/api/app/version')).body.android.minVersion, 3);
    // Tekrar yazılabilir (geri de alınabilir)
    await srv.admin('PUT', '/api/admin/app-version', { minVersion: 2 });
    assert.equal((await srv.req('GET', '/api/app/version')).body.android.minVersion, 2);
  } finally {
    srv.close();
  }
});

test('AdMob reklam birimi: ortam değişkeninden (iki ad da), biçim denetimi; /api/app/version ile uygulamaya', async () => {
  const unit = 'ca-app-pub-2901668175171580/5773730414';
  assert.equal(admobUnitFrom({ VITE_ADMOB_INTERSTITIAL_ID: ` ${unit} ` }), unit);
  assert.equal(admobUnitFrom({ ADMOB_INTERSTITIAL_ID: unit }), unit);
  assert.equal(admobUnitFrom({}), null);
  for (const bad of ['ca-app-pub-2901668175171580~3347511713', 'abc', 'ca-app-pub-1/2']) assert.equal(admobUnitFrom({ ADMOB_INTERSTITIAL_ID: bad }, {}), null, bad);
  const srv = await startServer({ admobInterstitialId: unit });
  try {
    assert.equal((await srv.req('GET', '/api/app/version')).body.android.admobInterstitialId, unit);
  } finally {
    srv.close();
  }
  const none = await startServer();
  try {
    assert.equal((await none.req('GET', '/api/app/version')).body.android.admobInterstitialId, null);
  } finally {
    none.close();
  }
});
