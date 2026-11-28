import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findProvince } from '../turkey.js';
import { izmirChainOf } from '../cafeChains.js';

const seed = JSON.parse(readFileSync(new URL('../seed-places.json', import.meta.url), 'utf8'));

// Kullanıcının adını verdiği noktalar (zincir kafe şubeleri kullanıcı isteğiyle kaldırıldı)
const NAMED = {
  avm: ['seed-optimum-avm', 'seed-forum-bornova', 'seed-istinyepark-izmir', 'seed-agora-avm', 'seed-hilltown-karsiyaka',
    'seed-mavibahce-avm', 'seed-konak-pier', 'seed-point-bornova', 'seed-ege-perla'],
  belediye: ['seed-wc-buca-hasanaga', 'seed-wc-sirinyer', 'seed-wc-konak-kemeralti', 'seed-wc-alsancak-gundogdu', 'seed-wc-kulturpark',
    'seed-wc-bornova-meydan', 'seed-wc-karsiyaka-iskele', 'seed-wc-bostanli-sahil'],
};

test('named places present with their category', () => {
  const byId = new Map(seed.map((p) => [p.id, p]));
  for (const [category, ids] of Object.entries(NAMED)) {
    for (const id of ids) {
      assert.ok(byId.has(id), `${id} eksik`);
      assert.equal(byId.get(id).category, category, id);
    }
  }
});

test('başlangıç verisi yalnızca İzmir', () => {
  assert.deepEqual([...new Set(seed.map((p) => p.province))], ['İzmir']);
});

test('İzmir zincir şubeleri: onaylı 7 zincirin her birinden şube var, tür doğru, erişim bilinmiyor', () => {
  const chains = seed.map((p) => [p, izmirChainOf({ name: p.name })]).filter(([, c]) => c);
  for (const name of ['Starbucks', 'Kahve Dünyası', "McDonald's", 'Burger King', 'KFC', 'Popeyes', 'Köfteci Yusuf']) {
    assert.ok(chains.some(([, c]) => c.name === name), `${name} şubesi yok`);
  }
  for (const [p, c] of chains) {
    assert.equal(p.category, c.category, p.id);
    assert.equal(p.publicAccess, null, p.id);
  }
});

test('province-wide scan adds more than the named 24', () => {
  assert.ok(seed.length > 24, `toplam ${seed.length}`);
});

test('her kayıt Türkiye sınırları içinde, il/ilçesi listede ve ilinin yakınında (İzmir dışı illerde de)', () => {
  for (const p of seed) {
    assert.ok(p.lat >= 35.8 && p.lat <= 42.2 && p.lng >= 25.6 && p.lng <= 44.9, `${p.id} ${p.lat},${p.lng}`);
    const il = findProvince(p.province);
    assert.ok(il, `${p.id}: il yok (${p.province})`);
    assert.equal(il.il, p.province, `${p.id}: il yazımı listedekiyle aynı`);
    assert.ok(il.ilceler.includes(p.district), `${p.id}: ${p.district} ${p.province} ilçesi değil`);
    // il merkezinden en fazla ~150 km (yanlış ile düşen konumları yakalar)
    const km = Math.hypot(p.lat - il.lat, (p.lng - il.lng) * Math.cos((p.lat * Math.PI) / 180)) * 111;
    assert.ok(km < 150, `${p.id}: il merkezine ${Math.round(km)} km`);
  }
});

test('no rating fields present', () => {
  for (const p of seed) {
    for (const k of ['cleanliness', 'comfort', 'rating', 'ratingCount', 'votes', 'stats']) assert.equal(p[k], undefined, `${p.id}.${k}`);
  }
});

test('ids and osm ids unique', () => {
  assert.equal(new Set(seed.map((p) => p.id)).size, seed.length);
  const osm = seed.filter((p) => p.osm).map((p) => `${p.osm.type}${p.osm.id}`);
  assert.equal(new Set(osm).size, osm.length);
});

test('category is one of the allowed values', () => {
  for (const p of seed) assert.ok(['avm', 'kafe', 'restoran', 'belediye', 'park', 'diger'].includes(p.category), p.id);
});

test('approximate places say so in the address and have a district', () => {
  const approx = seed.filter((p) => p.approximate);
  assert.ok(approx.length > 0);
  for (const p of approx) {
    assert.match(p.address ?? '', /yaklaşık konum/, p.id);
    assert.ok(p.district, `${p.id} ilçesiz`);
  }
});

test('OSM toilet position and access tags are carried over', () => {
  for (const p of seed) {
    assert.ok([undefined, null, 'alafranga', 'alaturka', 'ikisi'].includes(p.toiletType), p.id);
    assert.ok([undefined, null, true, false].includes(p.publicAccess), p.id);
  }
  assert.ok(seed.some((p) => p.toiletType), 'en az bir mekanda OSM toilets:position');
  assert.ok(seed.some((p) => p.publicAccess === true), 'en az bir mekanda OSM access=yes');
});
