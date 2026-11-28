/**
 * İzmir'deki onaylı zincir şubelerini (server/cafeChains.js IZMIR_CHAINS) OpenStreetMap'ten İzmir başlangıç listesine
 * (server/seed-places.json) ekler.
 *
 *   NODE_USE_ENV_PROXY=1 node scripts/import-izmir-chains.mjs [önbellek-klasörü]
 *
 * - Kaynak: İzmir il sınırı (ISO3166-2 TR-35) içindeki amenity=cafe|fast_food|restaurant; ilçe, OSM ilçe sınırından.
 * - Erişim bilgisi boş (publicAccess: null): kullanıcı oylarıyla belirlenir. Fotoğraf yok.
 * - Aynı şubenin nokta + alan kopyaları (30 m, aynı zincir) ve listede zaten olan aynı zincir şubesi (40 m) eklenmez.
 * - Tekrar çalıştırılabilir: listede olan kimlikler yeniden eklenmez.
 * Veri © OpenStreetMap katkıcıları (ODbL).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findDistrict, findProvince } from '../server/turkey.js';
import { izmirChainOf } from '../server/cafeChains.js';

const cache = process.argv[2] ?? '.osm-cache/izmir';
mkdirSync(cache, { recursive: true });
const SEED = new URL('../server/seed-places.json', import.meta.url);
const OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const IZ = 'area["ISO3166-2"="TR-35"]->.iz;';
const AMENITY = '["amenity"~"^(cafe|fast_food|restaurant)$"]';

async function cached(name, query) {
  const file = join(cache, name);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (const url of OVERPASS) {
    const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': 'osm-poi-import/1.0' }, body: new URLSearchParams({ data: query }) }).catch(() => null);
    const data = r?.ok ? await r.json() : null;
    // Alan veritabanı eski bir sunucu hata vermeden boş döner: sıradakini dene
    if (data?.elements?.length) {
      writeFileSync(file, JSON.stringify(data));
      return data;
    }
    console.warn(`[overpass] ${url} → ${r ? r.status : 'bağlantı yok'} / boş`);
  }
  throw new Error('Overpass sunucularına ulaşılamadı');
}

const pois = await cached('pois.json', `[out:json][timeout:600];${IZ}(nwr(area.iz)${AMENITY};);out center tags;`);
const districts = await cached(
  'ilce.json',
  `[out:json][timeout:900];${IZ}rel(area.iz)["boundary"="administrative"]["admin_level"="6"];map_to_area->.ds;` +
    `foreach.ds->.d(.d out tags;(nwr(area.d)${AMENITY};);out ids;);`,
);
const districtOf = {};
let current = null;
for (const e of districts.elements) {
  if (e.type === 'area') current = e.tags?.name ?? null;
  else if (current) districtOf[`${e.type[0]}${e.id}`] ??= current;
}

const IZMIR = findProvince('İzmir');
const seed = JSON.parse(readFileSync(SEED, 'utf8'));
const unusable = (t) => t.disused === 'yes' || t.abandoned === 'yes' || ['private', 'no'].includes(t.access) ||
  Object.keys(t).some((k) => /^(abandoned|disused|was|razed|demolished):/.test(k));
const meters = (a, b) => {
  const k = Math.PI / 180;
  return Math.hypot((b.lng - a.lng) * k * Math.cos(((a.lat + b.lat) / 2) * k), (b.lat - a.lat) * k) * 6371000;
};
const near = (list, p, radius) => list.some((q) => q.chain === p.chain && meters(p, q) <= radius);

const existing = seed.map((p) => ({ ...p, chain: izmirChainOf({ name: p.name })?.name ?? null }));
const have = new Set(seed.map((p) => p.id));
const stats = { matched: 0, unusable: 0, noDistrict: 0, duplicate: 0, existing: 0, added: 0 };
const kept = [];
const candidates = pois.elements
  .map((e) => ({ e, chain: izmirChainOf(e.tags ?? {}) }))
  .filter(({ chain }) => chain)
  // Adlı ve alan olarak çizilmiş kayıt, aynı şubenin noktasından önce gelir
  .sort((a, b) => Number(!a.e.tags.name) - Number(!b.e.tags.name) || Number(a.e.type === 'node') - Number(b.e.type === 'node'));

for (const { e, chain } of candidates) {
  stats.matched++;
  const t = e.tags;
  if (unusable(t)) { stats.unusable++; continue; }
  const key = `${e.type[0]}${e.id}`;
  const id = `seed-osm-${key}`;
  const lat = Math.round((e.lat ?? e.center.lat) * 1e7) / 1e7;
  const lng = Math.round((e.lon ?? e.center.lon) * 1e7) / 1e7;
  const district = findDistrict(IZMIR, districtOf[key] ?? '');
  if (!district) { stats.noDistrict++; continue; }
  const p = {
    id, name: (t['name:tr'] || t.name || chain.name).replace(/\s+/g, ' ').trim().slice(0, 60), category: chain.category,
    district, address: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ') || null, lat, lng,
    hours: t.opening_hours ?? null, accessible: t.wheelchair === 'yes', babyChanging: t.changing_table === 'yes',
    toiletType: null, publicAccess: null, osm: { type: e.type, id: e.id }, approximate: false, province: 'İzmir', chain: chain.name,
  };
  if (have.has(id)) { stats.existing++; continue; }
  if (near(kept, p, 30)) { stats.duplicate++; continue; }
  if (near(existing, p, 40)) { stats.existing++; continue; }
  kept.push(p);
}

const out = [...seed, ...kept.sort((a, b) => a.id.localeCompare(b.id)).map(({ chain, ...p }) => p)];
writeFileSync(SEED, `${JSON.stringify(out, null, 1)}\n`);
stats.added = kept.length;
const byChain = {};
for (const p of kept) byChain[p.chain] = (byChain[p.chain] ?? 0) + 1;
console.log(stats, byChain);
