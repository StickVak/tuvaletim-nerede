import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandPlaces, withRows, type CompactPlaces } from './compactPlaces.ts';

const stats = { voteCount: 0, cleanliness: 0, comfort: 0, rating: 0, isPaid: true, avgPrice: null };
const status = { closed: false, closedReports: 0, noSupplies: 0, crowded: 0 };
const credit = { author: 'A', license: 'CC0', licenseUrl: null, page: 'https://commons.wikimedia.org/wiki/File:A.jpg' };

const payload = (): CompactPlaces => ({
  fields: ['id', 'name', 'category', 'province', 'district', 'lat', 'lng', 'photoCredit'],
  defaults: { stats: { cami: stats, avm: { ...stats, isPaid: false } }, status },
  places: [{ id: 'osm-w2', name: 'Oylu Cami', isFavorite: true } as never],
  rows: [
    ['osm-w1', 'Yeni Cami', 'cami', 'İzmir', 'Konak', 38.4, 27.1, credit],
    ['osm-w2', 'Oylu Cami', 'cami', 'İzmir', 'Konak', 38.5, 27.2, null],
    ['osm-w3', 'Agora', 'avm', 'İzmir', 'Balçova', 38.39, 27.05, null],
  ],
});

test('satırlar varsayılanlarla açılır, tam nesne aynı kimlikli satırın yerine geçer', () => {
  const out = expandPlaces(payload());
  assert.deepEqual(out.map((p) => p.id), ['osm-w2', 'osm-w1', 'osm-w3']);
  const w1 = out.find((p) => p.id === 'osm-w1')!;
  assert.equal(w1.source, 'osm');
  assert.equal(w1.hasPhoto, true);
  assert.deepEqual(w1.photoCredit, credit);
  assert.equal(w1.stats.isPaid, true);
  assert.equal(out.find((p) => p.id === 'osm-w3')!.stats.isPaid, false);
  assert.equal(out.find((p) => p.id === 'osm-w2')!.isFavorite, true);
});

test('tanınmayan alan sırası hata verir (sunucu/istemci sürüm uyuşmazlığı)', () => {
  assert.throws(() => expandPlaces({ ...payload(), fields: ['id', 'lat'] }), /biçimi tanınmadı/);
});

test('erişim bilgisi bilinmiyor (null): türe göre tahmin yok', () => {
  const out = expandPlaces(payload());
  assert.equal(out.find((p) => p.id === 'osm-w1')!.publicAccess, null);
  assert.equal(out.find((p) => p.id === 'osm-w3')!.publicAccess, null);
});

test('statik satır dosyası: rowsUrl indirilir (bir kez), gizlenen kimlikler atlanır', async () => {
  const { rows, ...rest } = payload();
  let calls = 0;
  const fakeFetch = (async (url: string) => {
    calls++;
    assert.equal(url, '/osm/places-abc.json');
    return new Response(JSON.stringify(rows));
  }) as unknown as typeof fetch;
  const r = await withRows({ ...rest, rowsUrl: '/osm/places-abc.json', hidden: ['osm-w3'] }, fakeFetch);
  assert.deepEqual(expandPlaces(r).map((p) => p.id), ['osm-w2', 'osm-w1']);
  await withRows({ ...rest, rowsUrl: '/osm/places-abc.json' }, fakeFetch);
  assert.equal(calls, 1, 'aynı dosya yeniden indirilmez');
  // satırları içeren yanıt olduğu gibi kalır
  const inline = payload();
  assert.equal(await withRows(inline, fakeFetch), inline);
});

test('statik satır dosyası inmezse anlaşılır hata; sonraki denemede yeniden istenir', async () => {
  const { rows: _rows, ...rest } = payload();
  let calls = 0;
  const failing = (async () => {
    calls++;
    return new Response('x', { status: 500 });
  }) as unknown as typeof fetch;
  await assert.rejects(withRows({ ...rest, rowsUrl: '/osm/places-hata.json' }, failing), /yüklenemedi/);
  await assert.rejects(withRows({ ...rest, rowsUrl: '/osm/places-hata.json' }, failing));
  assert.equal(calls, 2);
});
