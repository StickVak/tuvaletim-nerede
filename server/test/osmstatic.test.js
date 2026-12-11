import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './helpers.js';
import { compactRow } from '../routes/places.js';
import { readOsmFile } from '../osmPlaces.js';

const PHOTO = { url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/960px-X.jpg', page: 'https://commons.wikimedia.org/wiki/File:X.jpg', author: 'Ayşe', license: 'CC BY-SA 4.0', licenseUrl: null };
const ROWS = [
  ['osm-w1', 'Yeni Cami', 'cami', 'İzmir', 'Konak', 38.4189, 27.1287, PHOTO],
  ['osm-n2', 'Kocatepe Camii', 'cami', 'Ankara', 'Çankaya', 39.92, 32.85, null],
  ['osm-w3', 'Agora AVM', 'avm', 'İzmir', 'Balçova', 38.39, 27.05, null],
  ['osm-n4', 'Starbucks', 'kafe', 'Ankara', 'Çankaya', 39.91, 32.86, null],
  ['osm-n5', 'Umumi Tuvalet', 'belediye', 'Ankara', 'Çankaya', 39.93, 32.84, null],
];
const SEED = [{ id: 'seed-forum', name: 'Forum Bornova', category: 'avm', district: 'Bornova', lat: 38.4508, lng: 27.2114 }];

test('statik OSM dosyası kipi: liste düz OSM satırlarını içermez; değişenler, gizlenenler ve yönetim ucu doğru', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tn-osmst-'));
  const file = join(dir, 'osm.json');
  writeFileSync(file, JSON.stringify({ fields: [], rows: ROWS }));
  const body = JSON.stringify(readOsmFile(file).map((p) => compactRow({ ...p, photo_credit: p.photo ? JSON.stringify(p.photo) : null })));
  const srv = await startServer({
    seed: SEED, osmFile: file,
    osmStatic: () => ({ version: 'v1', url: '/osm/places-v1.json', read: async () => body }),
  });
  try {
    assert.equal(await srv.osmSync, 5);
    const list = async (token) => (await srv.req('GET', '/api/places?compact=1', null, token)).body;

    let c = await list();
    assert.equal(c.rowsUrl, '/osm/places-v1.json');
    assert.equal(c.rows, undefined, 'satırlar yanıtta değil');
    assert.deepEqual(c.places.map((p) => p.id), ['seed-forum'], 'yalnızca OSM dışı mekan');
    assert.deepEqual(c.hidden, []);
    // Statik dosyanın satırları API'nin eski kompakt satırlarıyla aynı biçimde (atıf: adres yok, yazar/lisans var)
    const rows = JSON.parse(body);
    assert.deepEqual(rows[0], ['osm-w1', 'Yeni Cami', 'cami', 'İzmir', 'Konak', 38.4189, 27.1287, { author: 'Ayşe', license: 'CC BY-SA 4.0', licenseUrl: null, page: PHOTO.page, source: 'commons' }]);

    // Oy alan OSM mekanı tam nesne olarak gelir
    const user = await srv.register('osmoycu');
    assert.equal((await srv.req('PUT', '/api/places/osm-n2/vote', { cleanliness: 5, comfort: 4, isPaid: false }, user)).status, 200);
    c = await list(user);
    assert.deepEqual(c.places.map((p) => p.id).sort(), ['osm-n2', 'seed-forum']);
    assert.equal(c.places.find((p) => p.id === 'osm-n2').myVote.cleanliness, 5);

    // Yönetici düzenlemesi (ad) → tam nesne; kapatma ve silme → gizlenir
    assert.equal((await srv.admin('PATCH', '/api/admin/places/osm-w3', { name: 'Agora Alışveriş Merkezi' })).status, 200);
    assert.equal((await srv.admin('PATCH', '/api/admin/places/osm-n4', { closed: true })).status, 200);
    assert.equal((await srv.admin('DELETE', '/api/admin/places/osm-n5')).status, 204);
    c = await list(user);
    assert.equal(c.places.find((p) => p.id === 'osm-w3')?.name, 'Agora Alışveriş Merkezi');
    assert.deepEqual(c.hidden.sort(), ['osm-n4', 'osm-n5']);

    // Değişmeyen liste 304 (ETag)
    const first = await fetch(`${srv.url}/api/places?compact=1`);
    const again = await fetch(`${srv.url}/api/places?compact=1`, { headers: { 'If-None-Match': first.headers.get('etag') } });
    assert.equal(again.status, 304);

    // Yönetim paneli: kapalı mekan gizlenmez (closedAt ile gelir); satırlar ana API'nin yönetim ucundan
    const a = (await srv.admin('GET', '/api/admin/places?compact=1')).body;
    assert.equal(a.rowsUrl, '/api/admin/osm-rows/v1');
    assert.ok(a.places.find((p) => p.id === 'osm-n4')?.closedAt);
    assert.deepEqual(a.hidden, ['osm-n5']);
    const rowsRes = await srv.admin('GET', '/api/admin/osm-rows/v1');
    assert.equal(rowsRes.status, 200);
    assert.equal(rowsRes.body.length, 5);
    assert.equal((await srv.admin('GET', '/api/admin/osm-rows/eski')).status, 404);
    assert.equal((await srv.req('GET', '/api/admin/osm-rows/v1')).status, 401, 'anahtarsız erişilemez');
  } finally {
    srv.close();
  }
});
