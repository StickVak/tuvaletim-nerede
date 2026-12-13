import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildClusterIndex, clusterBadge, CLUSTER_MAX_ZOOM, visibleItems } from './clusters.ts';

// Türkiye kutusunda 48 bin rastgele (ama tekrarlanabilir) nokta
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const places = Array.from({ length: 48000 }, (_, i) => ({ id: `p${i}`, lat: 36 + rnd() * 6, lng: 26 + rnd() * 18 }));
const TR: [number, number, number, number] = [25.5, 35.5, 45, 42.5];

test('48 bin nokta hızlı indekslenir; ülke görünümünde az sayıda küme, toplamı tüm noktalar', () => {
  const t0 = performance.now();
  const index = buildClusterIndex(places);
  const ms = performance.now() - t0;
  assert.ok(ms < 1500, `indeks ${ms.toFixed(0)} ms sürdü`);
  const items = visibleItems(index, places, TR, 5);
  assert.ok(items.length < 600, `${items.length} öğe`);
  const total = items.reduce((n, it) => n + (it.kind === 'cluster' ? it.count : 1), 0);
  assert.equal(total, places.length);
});

test('kümeleme sınırının üstünde yalnızca kutu içindeki tek tek noktalar döner', () => {
  const index = buildClusterIndex(places);
  const box: [number, number, number, number] = [30, 38, 30.02, 38.02];
  const items = visibleItems(index, places, box, CLUSTER_MAX_ZOOM + 1);
  const inside = places.filter((p) => p.lng >= 30 && p.lng <= 30.02 && p.lat >= 38 && p.lat <= 38.02);
  assert.ok(items.every((it) => it.kind === 'point'));
  assert.deepEqual(items.map((it) => (it.kind === 'point' ? it.place.id : '')).sort(), inside.map((p) => p.id).sort());
});

test('kümenin açılacağı yakınlaştırma, küme seviyesinden büyüktür', () => {
  const index = buildClusterIndex(places);
  const c = visibleItems(index, places, TR, 6).find((it) => it.kind === 'cluster');
  assert.ok(c && c.kind === 'cluster');
  assert.ok(index.getClusterExpansionZoom(c.id) > 6);
});

test('küme baloncuğu: sayıya göre 4 boy, binler kısaltılır', () => {
  assert.deepEqual(clusterBadge(2), { size: 26, label: '2', tier: 1 });
  assert.deepEqual(clusterBadge(57), { size: 30, label: '57', tier: 2 });
  assert.deepEqual(clusterBadge(999), { size: 34, label: '999', tier: 3 });
  assert.equal(clusterBadge(1250).label, '1,3B');
  assert.equal(clusterBadge(1000).label, '1B');
  assert.equal(clusterBadge(12400).label, '12B');
  assert.equal(clusterBadge(12400).size, 38);
});
