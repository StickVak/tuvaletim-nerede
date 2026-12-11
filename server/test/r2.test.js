import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';

const JPEG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]).toString('base64');

/** Bellek içi R2 taklidi (put/get/delete) */
function fakeBucket() {
  const objects = new Map();
  return {
    objects,
    async put(key, value, opts) {
      objects.set(key, { bytes: Buffer.from(value), contentType: opts?.httpMetadata?.contentType });
    },
    async get(key) {
      const o = objects.get(key);
      return o ? { arrayBuffer: async () => o.bytes.buffer.slice(o.bytes.byteOffset, o.bytes.byteOffset + o.bytes.length) } : null;
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}

const SEED = [{ id: 'seed-forum', name: 'Forum Bornova', category: 'avm', district: 'Bornova', lat: 38.45, lng: 27.21 }];

test('R2: mekan fotoğrafı ve profil fotoğrafı depoya yazılır, oradan sunulur ve silinir', async () => {
  const bucket = fakeBucket();
  const srv = await startServer({ seed: SEED, bucket });
  try {
    const user = await srv.register('r2kullanici');
    const sub = await srv.req('POST', '/api/pending', {
      name: 'R2 WC', category: 'kafe', lat: 38.44, lng: 27.14, province: 'İzmir', district: 'Konak',
      vote: { cleanliness: 4, comfort: 4, isPaid: false }, photo: JPEG,
    }, user);
    assert.equal(sub.status, 201);
    const placeKeys = [...bucket.objects.keys()].filter((k) => k.startsWith('places/'));
    assert.equal(placeKeys.length, 1);
    assert.equal(bucket.objects.get(placeKeys[0]).contentType, 'image/jpeg');

    // Yönetici onaylar → herkese açık fotoğraf ucu R2'deki baytları döner
    const approved = await srv.admin('POST', `/api/admin/pending/${sub.body.id}/approve`);
    assert.equal(approved.status, 200);
    const res = await fetch(`${srv.url}/api/places/${approved.body.id}/photo`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'image/jpeg');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), Buffer.from(JPEG.split(',')[1], 'base64'));

    // Profil fotoğrafı: avatars/ altında; değiştirilince eskisi silinir
    const a1 = await srv.req('PUT', '/api/profile/avatar', { image: JPEG }, user);
    assert.equal(a1.status, 200);
    const avatar = await fetch(srv.url + a1.body.user.avatarUrl);
    assert.equal(avatar.status, 200);
    const a2 = await srv.req('PUT', '/api/profile/avatar', { image: JPEG }, user);
    assert.equal([...bucket.objects.keys()].filter((k) => k.startsWith('avatars/')).length, 1);
    assert.notEqual(a2.body.user.avatarUrl, a1.body.user.avatarUrl);
    assert.equal((await fetch(srv.url + a1.body.user.avatarUrl)).status, 404);

    // Mekan silinince fotoğrafı da R2'den silinir
    assert.equal((await srv.admin('DELETE', `/api/admin/places/${approved.body.id}`)).status, 204);
    assert.equal([...bucket.objects.keys()].filter((k) => k.startsWith('places/')).length, 0);
  } finally {
    srv.close();
  }
});

test('R2: depo hatası anlaşılır 502 döner, olmayan dosya 404', async () => {
  const bucket = { ...fakeBucket(), put: async () => { throw new Error('R2 kapalı'); } };
  const srv = await startServer({ seed: SEED, bucket });
  try {
    const user = await srv.register('r2hata');
    const r = await srv.req('PUT', '/api/profile/avatar', { image: JPEG }, user);
    assert.equal(r.status, 502);
    assert.equal((await fetch(`${srv.url}/api/avatars/1-${'a'.repeat(32)}.jpg`)).status, 404);
  } finally {
    srv.close();
  }
});
