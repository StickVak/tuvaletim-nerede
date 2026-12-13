import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';

const SEED = [{ id: 'seed-forum', name: 'Forum Bornova', category: 'avm', district: 'Bornova', lat: 38.45, lng: 27.21 }];
const JPG = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64');

/** Kullanıcıya her türden veri ekler */
async function fill(srv, token) {
  await srv.req('PUT', '/api/places/seed-forum/vote', { cleanliness: 4, comfort: 4, isPaid: false, comment: 'İyi' }, token);
  await srv.req('PUT', '/api/favorites/seed-forum', null, token);
  await srv.req('POST', '/api/places/seed-forum/reports', { type: 'crowded' }, token);
  await srv.req('POST', '/api/pending', { name: 'Yeni Yer WC', category: 'park', lat: 38.4, lng: 27.1, province: 'İzmir', district: 'Konak', vote: { cleanliness: 3, comfort: 3, isPaid: false }, photo: JPG }, token);
}
const countOf = async (srv, id) => {
  const n = async (t) => (await srv.db.get(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, [id])).n;
  return { votes: await n('votes'), favorites: await n('favorites'), reports: await n('status_reports'), pending: await n('pending_places') };
};
const ZERO = { votes: 0, favorites: 0, reports: 0, pending: 0 };

test('verilerimi sil: katkılar silinir, hesap ve giriş kalır; şifre zorunlu', async () => {
  const srv = await startServer({ seed: SEED });
  try {
    const { token, user } = await srv.registerFull('silinecekveri');
    await fill(srv, token);
    await srv.req('PATCH', '/api/profile', { bio: 'Merhaba' }, token);
    assert.notDeepEqual(await countOf(srv, user.id), ZERO);

    assert.equal((await srv.req('POST', '/api/profile/delete', { scope: 'data' }, token)).status, 400);
    assert.equal((await srv.req('POST', '/api/profile/delete', { scope: 'data', password: 'yanlis' }, token)).body.field, 'password');
    assert.equal((await srv.req('POST', '/api/profile/delete', { scope: 'her-sey', password: 'secret1' }, token)).status, 400);
    assert.equal((await srv.req('POST', '/api/profile/delete', { scope: 'data', password: 'secret1' })).status, 401);

    const r = await srv.req('POST', '/api/profile/delete', { scope: 'data', password: 'secret1' }, token);
    assert.equal(r.status, 200);
    assert.equal(r.body.user.bio, '');
    assert.deepEqual(await countOf(srv, user.id), ZERO);
    assert.equal((await srv.req('GET', '/api/auth/me', null, token)).status, 200);
    assert.equal((await srv.req('POST', '/api/auth/login', { username: 'silinecekveri', password: 'secret1' })).status, 200);
  } finally {
    srv.close();
  }
});

test('hesabımı sil: kullanıcı ve tüm kayıtları silinir, oturum kapanır; eklediği onaylı mekan anonim kalır', async () => {
  const srv = await startServer({ seed: SEED });
  try {
    const { token, user } = await srv.registerFull('silinecekhesap');
    const other = await srv.registerFull('kalankisi');
    await fill(srv, token);
    await fill(srv, other.token);
    await srv.db.run("UPDATE places SET added_by = ? WHERE id = 'seed-forum'", [user.id]);

    const r = await srv.req('POST', '/api/profile/delete', { scope: 'account', password: 'secret1' }, token);
    assert.equal(r.status, 204);
    assert.match(r.headers.get('set-cookie') ?? '', /Max-Age=0/);
    assert.equal(await srv.db.get('SELECT id FROM users WHERE id = ?', [user.id]), undefined);
    assert.deepEqual(await countOf(srv, user.id), ZERO);
    assert.equal((await srv.db.get('SELECT COUNT(*) AS n FROM trusted_devices WHERE user_id = ?', [user.id])).n, 0);
    assert.equal((await srv.db.get("SELECT added_by FROM places WHERE id = 'seed-forum'")).added_by, null);
    assert.equal((await srv.req('GET', '/api/auth/me', null, token)).status, 401);
    assert.equal((await srv.req('POST', '/api/auth/login', { username: 'silinecekhesap', password: 'secret1' })).status, 401);
    // Başkasının verisine dokunulmaz
    assert.deepEqual(await countOf(srv, other.user.id), { votes: 1, favorites: 1, reports: 1, pending: 1 });
    // Aynı e-posta/kullanıcı adıyla yeniden kayıt olunabilir
    await srv.registerFull('silinecekhesap');
  } finally {
    srv.close();
  }
});

test('şifresiz (Google) hesap e-posta koduyla siler; silme kodu şifre değiştirmede geçmez', async () => {
  const srv = await startServer({ seed: SEED });
  try {
    const { token, user } = await srv.registerFull('googlecu');
    await srv.db.run("UPDATE users SET password_hash = 'oauth$x' WHERE id = ?", [user.id]);

    assert.equal((await srv.req('POST', '/api/profile/delete', { scope: 'account' }, token)).body.field, 'code');
    const sent = await srv.req('POST', '/api/profile/delete/code', {}, token);
    assert.equal(sent.status, 200);
    assert.match(sent.body.sentTo, /\*/);
    const code = srv.deleteOutbox.at(-1).code;
    assert.equal((await srv.req('POST', '/api/profile/password', { code, newPassword: 'yenisifre1' }, token)).status, 400);
    assert.equal((await srv.req('POST', '/api/profile/delete', { scope: 'account', code: '000000' === code ? '111111' : '000000' }, token)).body.field, 'code');
    assert.equal((await srv.req('POST', '/api/profile/delete', { scope: 'account', code }, token)).status, 204);
    assert.equal(await srv.db.get('SELECT id FROM users WHERE id = ?', [user.id]), undefined);
  } finally {
    srv.close();
  }
});
