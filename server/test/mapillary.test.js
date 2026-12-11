import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMapillary, mapillaryCredit, pickImage, searchBox } from '../mapillary.js';
import { photoCredit } from '../osmPlaces.js';
import { appCsp } from '../security.js';
import { startServer } from './helpers.js';

const NOW = Date.parse('2026-12-11T00:00:00Z');
const year = (y) => Date.parse(`${y}-06-01T00:00:00Z`);
const place = { id: 'osm-n1', category: 'belediye', lat: 39.92, lng: 32.85 };
// Mekanın 20 m güneyinden kuzeye (0°) bakan görsel
const south = (o = {}) => ({ id: '71001000', computed_geometry: { type: 'Point', coordinates: [32.85, 39.92 - 20 / 111320] }, computed_compass_angle: 0, captured_at: year(2024), creator: { username: 'ayse' }, ...o });

test('seçim: mekana dönük yakın görsel; ters bakan, 360°, uzak ve bozuk olanlar elenir', () => {
  assert.deepEqual(pickImage(place, [south()], NOW), mapillaryCredit('71001000', 'ayse'));
  assert.equal(pickImage(place, [south({ computed_compass_angle: 180 })], NOW), null, 'ters yöne bakıyor');
  assert.equal(pickImage(place, [south({ is_pano: true })], NOW), null, '360°');
  assert.equal(pickImage(place, [south({ computed_geometry: { coordinates: [32.85, 39.92 - 100 / 111320] } })], NOW), null, 'tuvalet için 100 m uzak');
  assert.equal(pickImage(place, [south({ id: '12ab' })], NOW), null, 'geçersiz kimlik');
  assert.equal(pickImage(place, [{ id: '71002000' }], NOW), null, 'konumsuz');
  // Çok yakınsa yön önemsiz; yön bilgisi yoksa yalnızca çok yakın olan alınır
  const near = south({ id: '71003000', computed_geometry: { coordinates: [32.85, 39.92 - 5 / 111320] }, computed_compass_angle: 180 });
  assert.equal(pickImage(place, [near], NOW)?.id, '71003000');
  // AVM: geniş yarıçap
  assert.equal(pickImage({ ...place, category: 'avm' }, [south({ computed_geometry: { coordinates: [32.85, 39.92 - 100 / 111320] } })], NOW)?.id, '71001000');
});

test('seçim: yeni ve yakın fotoğraf yeğlenir', () => {
  const old = south({ id: '72001000', captured_at: year(2015) });
  const fresh = south({ id: '72002000', captured_at: year(2025) });
  assert.equal(pickImage(place, [old, fresh], NOW).id, '72002000');
  const far = south({ id: '72003000', computed_geometry: { coordinates: [32.85, 39.92 - 38 / 111320] }, captured_at: year(2025) });
  const close = south({ id: '72004000', computed_geometry: { coordinates: [32.85, 39.92 - 10 / 111320] }, captured_at: year(2025) });
  assert.equal(pickImage(place, [far, close], NOW).id, '72004000');
});

test('arama kutusu: türe göre yarıçap, batı,güney,doğu,kuzey', () => {
  const [w, s, e, n] = searchBox(place).split(',').map(Number);
  assert.ok(w < 32.85 && e > 32.85 && s < 39.92 && n > 39.92);
  assert.ok(Math.abs((n - s) * 111320 - 80) < 1, 'tuvalet: 2 × 40 m');
});

test('güncel adres: anahtarla istenir, yalnızca fbcdn adresi kabul edilir, önbelleğe alınır', async () => {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push([url, opts.headers.Authorization]);
    const field = url.includes('thumb_256_url') ? 'thumb_256_url' : 'thumb_1024_url';
    const value = url.includes('/999999?') ? 'https://evil.example/x.jpg' : `https://scontent-ist1-1.xx.fbcdn.net/${field}.jpg?oe=1`;
    return new Response(JSON.stringify({ [field]: value }));
  };
  const m = createMapillary({ token: 'MLY|test', fetchImpl });
  assert.equal(await m.thumb('123456', 'thumb'), 'https://scontent-ist1-1.xx.fbcdn.net/thumb_256_url.jpg?oe=1');
  assert.equal(await m.thumb('123456'), 'https://scontent-ist1-1.xx.fbcdn.net/thumb_1024_url.jpg?oe=1');
  assert.equal(await m.thumb('123456', 'thumb'), 'https://scontent-ist1-1.xx.fbcdn.net/thumb_256_url.jpg?oe=1');
  assert.equal(calls.length, 2, 'ikinci küçük resim önbellekten');
  assert.deepEqual(calls[0], ['https://graph.mapillary.com/123456?fields=thumb_256_url', 'OAuth MLY|test'], 'anahtar adreste değil başlıkta');
  assert.equal(await m.thumb('999999'), null, 'izin dışı adres');
  assert.equal(await m.thumb('../x'), null, 'geçersiz kimlik istek yapmaz');
  assert.equal(await createMapillary({ token: null, fetchImpl }).thumb('123456'), null);
  const failing = createMapillary({ token: 't', fetchImpl: async () => new Response('', { status: 500 }), log: {} });
  assert.equal(await failing.thumb('123456'), null);
});

test('photo_credit doğrulaması ve CSP', () => {
  assert.deepEqual(photoCredit(JSON.stringify(mapillaryCredit('123456', 'ali'))), mapillaryCredit('123456', 'ali'));
  assert.equal(photoCredit(JSON.stringify({ source: 'mapillary', id: 'x', page: 'p' })), null);
  assert.match(appCsp(), /img-src [^;]*https:\/\/\*\.fbcdn\.net/);
});

test('fotoğraf ucu Mapillary görseline yönlendirir; atıf kaynağıyla listelenir; anahtar yoksa 404', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tn-mly-'));
  const file = join(dir, 'osm.json');
  writeFileSync(file, JSON.stringify({ fields: [], rows: [['osm-n7', 'Umumi Tuvalet', 'belediye', 'Ankara', 'Çankaya', 39.92, 32.85, mapillaryCredit('765432', 'veli')]] }));
  const mapillary = { enabled: true, thumb: async (id, size) => `https://scontent.xx.fbcdn.net/${id}-${size ?? 'buyuk'}.jpg` };
  const srv = await startServer({ osmFile: file, mapillary });
  try {
    await srv.osmSync;
    const res = await fetch(`${srv.url}/api/places/osm-n7/photo?size=thumb`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), 'https://scontent.xx.fbcdn.net/765432-thumb.jpg');
    assert.equal(res.headers.get('cache-control'), 'public, max-age=3600');
    const c = (await srv.req('GET', '/api/places?compact=1')).body;
    const row = c.rows.find((r) => r[0] === 'osm-n7');
    assert.deepEqual(row[7], { author: 'veli', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', page: 'https://www.mapillary.com/app/?pKey=765432', source: 'mapillary' });
  } finally {
    srv.close();
  }
  const none = await startServer({ osmFile: file });
  try {
    await none.osmSync;
    assert.equal((await fetch(`${none.url}/api/places/osm-n7/photo`, { redirect: 'manual' })).status, 404);
  } finally {
    none.close();
  }
});
