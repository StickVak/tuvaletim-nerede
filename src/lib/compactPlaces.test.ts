import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandPlaces, type CompactPlaces } from './compactPlaces.ts';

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
