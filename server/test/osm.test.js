import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './helpers.js';
import { openDb } from '../db.js';
import { syncOsmPlaces } from '../osmPlaces.js';
import { getPlace } from '../routes/places.js';

const PHOTO = { url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/960px-X.jpg', page: 'https://commons.wikimedia.org/wiki/File:X.jpg', author: 'Ayşe', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0' };
const ROWS = [
  ['osm-w1', 'Yeni Cami', 'cami', 'İzmir', 'Konak', 38.4189, 27.1287, PHOTO],
  ['osm-n2', 'Cami', 'cami', 'Ankara', 'Çankaya', 39.92, 32.85, null],
  ['osm-w3', 'Agora AVM', 'avm', 'İzmir', 'Balçova', 38.39, 27.05, null],
  // seed'deki Forum Bornova'ya 100 m: aynı AVM, eklenmez
  ['osm-w4', 'Forum Bornova AVM', 'avm', 'İzmir', 'Bornova', 38.4508, 27.2105, null],
  // Commons dışı görsel adresi: yok sayılır
  ['osm-w5', 'Hisar Camii', 'cami', 'İzmir', 'Konak', 38.42, 27.13, { ...PHOTO, url: 'https://evil.example/x.jpg' }],
];
const osmFile = (dir, rows = ROWS) => {
  const f = join(dir, 'osm.json');
  writeFileSync(f, JSON.stringify({ fields: ['id', 'name', 'category', 'province', 'district', 'lat', 'lng', 'photo'], rows }));
  return f;
};
const SEED = [{ id: 'seed-forum', name: 'Forum Bornova', category: 'avm', district: 'Bornova', lat: 38.4508, lng: 27.2114 }];

/** İstemcideki expandPlaces'in sunucu testindeki karşılığı: satırlar + yerine geçen tam nesneler */
const listAll = async (token) => {
  const c = (await srv.req('GET', '/api/places?compact=1', null, token)).body;
  const full = new Map(c.places.map((p) => [p.id, p]));
  return [...c.places, ...c.rows.filter((r) => !full.has(r[0])).map((r) => ({ id: r[0], name: r[1], category: r[2], source: 'osm', hasPhoto: Boolean(r[7]), photoCredit: r[7] }))];
};

let srv;
before(async () => {
  srv = await startServer({ seed: SEED, osmFile: osmFile(mkdtempSync(join(tmpdir(), 'tn-osm-'))) });
  assert.equal(await srv.osmSync, 4);
});
after(() => srv.close());

test('OSM camileri/AVMleri eklenir; aynı türden yakın seed mekanı varsa kopya eklenmez', async () => {
  const all = await listAll();
  assert.deepEqual(all.map((p) => p.id).sort(), ['osm-n2', 'osm-w1', 'osm-w3', 'osm-w5', 'seed-forum']);
  // Kompaktsız eski uç on binlerce düz OSM kaydını göndermez (yanıt büyümesin)
  assert.deepEqual((await srv.req('GET', '/api/places')).body.map((p) => p.id), ['seed-forum']);
  const cami = all.find((p) => p.id === 'osm-w1');
  assert.equal(cami.source, 'osm');
  assert.equal(cami.category, 'cami');
  assert.equal(cami.hasPhoto, true);
  assert.deepEqual(cami.photoCredit, { author: 'Ayşe', license: 'CC BY-SA 4.0', licenseUrl: PHOTO.licenseUrl, page: PHOTO.page, source: 'commons' });
  const evil = all.find((p) => p.id === 'osm-w5');
  assert.equal(evil.hasPhoto, false);
  assert.equal(evil.photoCredit, null);
});

test('OSM fotoğrafı yalnızca Wikimedia Commons adresine yönlendirir', async () => {
  const ok = await fetch(`${srv.url}/api/places/osm-w1/photo`, { redirect: 'manual' });
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.get('location'), PHOTO.url);
  const thumb = await fetch(`${srv.url}/api/places/osm-w1/photo?size=thumb`, { redirect: 'manual' });
  assert.equal(thumb.headers.get('location'), 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/250px-X.jpg');
  const bad = await fetch(`${srv.url}/api/places/osm-w5/photo`, { redirect: 'manual' });
  assert.equal(bad.status, 404);
});

test('kompakt liste: düz OSM kayıtları satır, oy almış olanlar ayrıca tam nesne; açınca aynı alanlar', async () => {
  const token = await srv.register('osmci');
  const v = await srv.req('PUT', '/api/places/osm-w3/vote', { cleanliness: 5, comfort: 4, isPaid: false, priceAmount: null, comment: null }, token);
  assert.equal(v.status, 200);
  const c = (await srv.req('GET', '/api/places?compact=1', null, token)).body;
  assert.deepEqual(c.fields, ['id', 'name', 'category', 'province', 'district', 'lat', 'lng', 'photoCredit']);
  assert.deepEqual(c.rows.map((r) => r[0]).sort(), ['osm-n2', 'osm-w1', 'osm-w3', 'osm-w5']);
  assert.deepEqual(c.places.map((p) => p.id).sort(), ['osm-w3', 'seed-forum']);
  assert.equal(c.places.find((p) => p.id === 'osm-w3').stats.voteCount, 1);
  // Satırı tam nesneyle karşılaştır (istemcideki expandPlaces ile aynı varsayılanlar)
  const row = c.rows.find((r) => r[0] === 'osm-w1');
  const want = await getPlace(srv.db, 'osm-w1', null);
  assert.deepEqual(
    { id: row[0], name: row[1], category: row[2], province: row[3], district: row[4], lat: row[5], lng: row[6], photoCredit: row[7], stats: c.defaults.stats.cami, status: c.defaults.status },
    { id: want.id, name: want.name, category: want.category, province: want.province, district: want.district, lat: want.lat, lng: want.lng, photoCredit: want.photoCredit, stats: want.stats, status: want.status },
  );
  assert.deepEqual(
    { address: want.address, hours: want.hours, accessible: want.accessible, babyChanging: want.babyChanging, toiletType: want.toiletType, publicAccess: want.publicAccess, isFavorite: want.isFavorite, myVote: want.myVote },
    { address: null, hours: null, accessible: false, babyChanging: false, toiletType: null, publicAccess: null, isFavorite: false, myVote: null },
  );
  // Favoriye eklenen OSM kaydı ayrıca tam nesneyle gelir (isFavorite doğru görünsün)
  assert.equal((await srv.req('PUT', '/api/favorites/osm-n2', null, token)).status < 300, true);
  const c2 = (await srv.req('GET', '/api/places?compact=1', null, token)).body;
  assert.equal(c2.places.find((p) => p.id === 'osm-n2')?.isFavorite, true);
  // Satır yine listede; aynı kimlikli tam nesne (isFavorite: true) onun yerine geçer
});

test('liste önbelleği: yönetici düzenlemesi hemen yansır', async () => {
  await listAll();
  const r = await srv.admin('PATCH', '/api/admin/places/osm-w5', { name: 'Kocatepe Camii' });
  assert.equal(r.status, 200);
  assert.equal((await listAll()).find((p) => p.id === 'osm-w5').name, 'Kocatepe Camii');
});

test('yönetim kompakt listesi kalıcı kapalı OSM mekanını tam nesneyle içerir', async () => {
  assert.equal((await srv.admin('PATCH', '/api/admin/places/osm-w1', { closed: true })).status, 200);
  const c = (await srv.admin('GET', '/api/admin/places?compact=1')).body;
  assert.ok(c.places.find((p) => p.id === 'osm-w1')?.closedAt);
  assert.ok(!c.rows.some((r) => r[0] === 'osm-w1'));
  assert.ok(!(await listAll()).some((p) => p.id === 'osm-w1'));
});

test('silinen OSM mekanı yeniden eşitlemede geri gelmez; eşitleme tekrarlanabilir', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tn-osm2-'));
  const file = osmFile(dir);
  const db = await openDb(join(dir, 'x.db'));
  assert.equal(await syncOsmPlaces(db, file), 5);
  assert.equal(await syncOsmPlaces(db, file), 0);
  await db.deletePlace('osm-w1');
  assert.equal(await syncOsmPlaces(db, file), 0);
  assert.equal(await db.get("SELECT 1 AS x FROM places WHERE id = 'osm-w1'"), undefined);
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM places')).n, 4);
});

test('kompakt liste ETag: değişmediyse 304 (1 MB yeniden inmez); düzenleme ya da oy sonrası yeni sürüm', async () => {
  const get = (etag, token) =>
    fetch(`${srv.url}/api/places?compact=1`, { headers: { ...(etag ? { 'If-None-Match': etag } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  const first = await get();
  const etag = first.headers.get('etag');
  assert.ok(etag);
  assert.match(first.headers.get('cache-control'), /no-cache/);
  assert.equal((await get(etag)).status, 304);

  assert.equal((await srv.admin('PATCH', '/api/admin/places/osm-n2', { name: 'Hacı Bayram Camii' })).status, 200);
  const edited = await get(etag);
  assert.equal(edited.status, 200);
  const etag2 = edited.headers.get('etag');
  assert.notEqual(etag2, etag);

  const token = await srv.register('etagci');
  assert.equal((await srv.req('PUT', '/api/places/osm-n2/vote', { cleanliness: 3, comfort: 3, isPaid: true, priceAmount: null, comment: null }, token)).status, 200);
  const voted = await get(etag2);
  assert.equal(voted.status, 200);
  assert.equal((await voted.json()).places.find((p) => p.id === 'osm-n2').stats.voteCount, 1);
});

test('zincir kafe: aynı yerde aynı zincirin seed kafesi varsa (40 m) eklenmez; uzaktaki ya da başka zincir şubesi eklenir', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tn-osm3-'));
  const seedFile = join(dir, 'seed.json');
  writeFileSync(seedFile, JSON.stringify([{ id: 'seed-sb', name: 'Starbucks Alsancak', category: 'kafe', district: 'Konak', lat: 38.4362, lng: 27.1428 }]));
  const db = await openDb(join(dir, 'x.db'), { seedFile });
  const file = osmFile(dir, [
    ['osm-n10', 'Starbucks', 'kafe', 'İzmir', 'Konak', 38.43635, 27.14295, null], // ~20 m: aynı şube
    ['osm-n11', 'Starbucks', 'kafe', 'İzmir', 'Bornova', 38.4622, 27.2166, null],
    ['osm-n12', 'Coffy', 'kafe', 'İzmir', 'Konak', 38.43625, 27.14285, null], // ~10 m ama başka zincir: ayrı şube
  ]);
  assert.equal(await syncOsmPlaces(db, file), 2);
  assert.deepEqual((await db.all("SELECT id FROM places WHERE category = 'kafe' ORDER BY id")).map((r) => r.id), ['osm-n11', 'osm-n12', 'seed-sb']);
});

test('OSM dosyasında artık olmayan OSM mekanları silinir; dosya yoksa hepsi; diğer kaynaklara dokunulmaz', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tn-osm4-'));
  const seedFile = join(dir, 'seed.json');
  writeFileSync(seedFile, JSON.stringify(SEED));
  const db = await openDb(join(dir, 'x.db'), { seedFile });
  assert.equal(await syncOsmPlaces(db, osmFile(dir)), 4);
  await syncOsmPlaces(db, osmFile(dir, ROWS.slice(0, 1)));
  assert.deepEqual((await db.all("SELECT id FROM places WHERE source = 'osm'")).map((r) => r.id), ['osm-w1']);
  await syncOsmPlaces(db, join(dir, 'yok.json'));
  assert.equal((await db.get("SELECT COUNT(*) AS n FROM places WHERE source = 'osm'")).n, 0);
  assert.deepEqual((await db.all('SELECT id FROM places')).map((r) => r.id), ['seed-forum']);
});
