/**
 * Türkiye'deki tüm camileri, AVM'leri ve zincir kafeleri OpenStreetMap'ten içe aktarır → server/osm-places.json
 *
 *   NODE_USE_ENV_PROXY=1 node scripts/import-osm-places.mjs [önbellek-klasörü]
 *
 * Adımlar (her biri önbellek klasörüne yazılır; dosya varsa yeniden indirilmez — tazelemek için klasörü silin):
 *   1. pois.json   Overpass: amenity=place_of_worship + religion=muslim, shop=mall (Türkiye sınırı içinde)
 *   2. il.json / ilce.json   Overpass: her il (admin_level=4) / ilçe (admin_level=6) sınırının içindeki kayıtlar
 *   3. wikidata.json   Wikidata P18 görseli — yalnızca öğe gerçekten cami / AVM ise (yanlış bağlantılı görsel girmesin)
 *   4. commons.json   Wikimedia Commons: küçük resim adresi + yazar + lisans (atıf için)
 *
 * Eleme: harabe/terk edilmiş/özel erişimli kayıtlar, adı olmayan AVM'ler (çoğu pasaj/çarşı), seed-places.json'da zaten
 * olan OSM nesneleri, aynı caminin hem nokta hem alan olarak çizilmiş kopyaları (30 m).
 * Veri © OpenStreetMap katkıcıları (ODbL); görseller Wikimedia Commons'taki özgür lisanslarıyla.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findDistrict, findProvince, trKey } from '../server/turkey.js';
import { chainOf, sameKind } from '../server/cafeChains.js';

const cache = process.argv[2] ?? '.osm-cache';
mkdirSync(cache, { recursive: true });
const OUT = new URL('../server/osm-places.json', import.meta.url);
const SEED = new URL('../server/seed-places.json', import.meta.url);
const OVERPASS = ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const UA = 'osm-poi-import/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TR = 'area["ISO3166-1"="TR"][admin_level=2]->.tr;';
const SELECT = (a) => `nwr${a}["amenity"="place_of_worship"]["religion"="muslim"];nwr${a}["shop"="mall"];`;
const CAFE = (a) => `nwr${a}["amenity"="cafe"];`;
const membership = (level, select = SELECT) =>
  `[out:json][timeout:1500];${TR}rel(area.tr)["boundary"="administrative"]["admin_level"="${level}"];map_to_area->.ds;` +
  `foreach.ds->.d(.d out tags;(${select('(area.d)')});out ids;);`;

async function cached(name, load) {
  const file = join(cache, name);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const data = await load();
  writeFileSync(file, JSON.stringify(data));
  return data;
}

/** valid: sonucu kabul et; değilse sıradaki sunucu (alan veritabanı eski bir sunucu hata vermeden boş döner) */
async function overpass(query, valid = (d) => d.elements.length > 0) {
  for (const url of OVERPASS) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA }, body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(1_700_000) });
      if (r.ok) {
        const data = await r.json();
        if (valid(data)) return data;
        console.warn(`[overpass] ${url} → boş sonuç (alan veritabanı: ${data.osm3s?.timestamp_areas_base ?? '?'})`);
        continue;
      }
      console.warn(`[overpass] ${url} → ${r.status}`);
    } catch (e) {
      console.warn(`[overpass] ${url} → ${e.message}`);
    }
  }
  throw new Error('Overpass sunucularına ulaşılamadı');
}

/** foreach çıktısı: alan öğesi (tags.name), ardından o alandaki kayıtların kimlikleri → { "w123": "Ad" } */
function areaNames(data) {
  const out = {};
  let name = null;
  for (const e of data.elements) {
    if (e.type === 'area') name = e.tags?.name ?? null;
    else if (name) out[`${e.type[0]}${e.id}`] ??= name;
  }
  return out;
}

const pois = await cached('pois.json', () => overpass(`[out:json][timeout:900];${TR}(${SELECT('(area.tr)')});out center tags;`));
const il = await cached('il.json', () => overpass(membership(4)).then(areaNames));
const ilce = await cached('ilce.json', () => overpass(membership(6)).then(areaNames));
// Zincir kafeler: tüm OSM kafeleri indirilir, derlemede yalnızca bilinen zincirler (scripts/cafe-chains.mjs) kalır
const cafes = await cached('cafes.json', () => overpass(`[out:json][timeout:900];${TR}(${CAFE('(area.tr)')});out center tags;`));
const ilCafe = await cached('il-cafes.json', () => overpass(membership(4, CAFE)).then(areaNames));
const ilceCafe = await cached('ilce-cafes.json', () => overpass(membership(6, CAFE)).then(areaNames));

const wikidata = await cached('wikidata.json', async () => {
  const ids = [...new Set(pois.elements.map((e) => e.tags?.wikidata).filter((q) => /^Q\d+$/.test(q ?? '')))];
  const out = {};
  // cami (Q32815), AVM (Q11315), alışveriş merkezi türleri (Q31855, Q1028181)
  const CLASSES = 'wd:Q32815 wd:Q11315 wd:Q31855 wd:Q1028181';
  for (let i = 0; i < ids.length; i += 250) {
    const vals = ids.slice(i, i + 250).map((q) => `wd:${q}`).join(' ');
    const q = `SELECT ?item ?img WHERE { VALUES ?item { ${vals} } ?item wdt:P18 ?img . ?item wdt:P31/wdt:P279* ?cls . VALUES ?cls { ${CLASSES} } }`;
    for (let attempt = 0; attempt < 4; attempt++) {
      const r = await fetch('https://query.wikidata.org/sparql', {
        method: 'POST', body: new URLSearchParams({ query: q }),
        headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' },
      });
      if (!r.ok) {
        await sleep(5000);
        continue;
      }
      for (const b of (await r.json()).results.bindings) {
        out[b.item.value.split('/').pop()] ??= decodeURIComponent(b.img.value.split('/Special:FilePath/').pop()).replace(/_/g, ' ');
      }
      break;
    }
    await sleep(1000);
  }
  return out;
});

const fileOf = (t) => {
  if (t.wikidata && wikidata[t.wikidata]) return wikidata[t.wikidata];
  const c = t.wikimedia_commons;
  return c && /^File:/i.test(c) ? c.replace(/^File:/i, '').replace(/_/g, ' ') : null;
};

const commons = await cached('commons.json', async () => {
  const titles = [...new Set(pois.elements.map((e) => fileOf(e.tags ?? {})).filter(Boolean))];
  const strip = (h) =>
    String(h ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
  const out = {};
  for (let i = 0; i < titles.length; i += 50) {
    const params = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'url|extmetadata|mime', iiurlwidth: '800',
      iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl', titles: titles.slice(i, i + 50).map((t) => `File:${t}`).join('|'),
    });
    let j = null;
    for (let a = 0; a < 6 && !j; a++) {
      const r = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers: { 'User-Agent': UA } });
      if (r.ok) j = await r.json();
      else await sleep(4000 * (a + 1)); // 429: hız sınırı
    }
    for (const p of j?.query?.pages ?? []) {
      const ii = p.imageinfo?.[0];
      if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime)) continue;
      const m = ii.extmetadata ?? {};
      const license = strip(m.LicenseShortName?.value);
      if (!license) continue;
      out[p.title.replace(/^File:/, '')] = {
        url: ii.thumburl.split('?')[0], page: ii.descriptionurl, author: strip(m.Artist?.value).slice(0, 120) || null,
        license, licenseUrl: m.LicenseUrl?.value ?? null,
      };
    }
    await sleep(700);
  }
  return out;
});

// ---------- Derleme ----------
const seedOsm = new Set(JSON.parse(readFileSync(SEED, 'utf8')).filter((p) => p.osm).map((p) => `${p.osm.type[0]}${p.osm.id}`));
const unusable = (t) =>
  t.ruins === 'yes' || t.building === 'ruins' || t.historic === 'ruins' || t.abandoned === 'yes' || t.disused === 'yes' ||
  ['private', 'no'].includes(t.access) || Object.keys(t).some((k) => /^(abandoned|disused|was|razed|demolished):/.test(k));

/** OSM ilçe sınırının adı → listedeki ilçe ("Bolu" ilçesi = merkez ilçe, listede "Merkez") */
function districtOf(province, name) {
  if (!province || !name) return null;
  const direct = findDistrict(province, name) ?? findDistrict(province, name.replace(/\s+(ilçesi|merkez)$/i, ''));
  if (direct) return direct;
  if (trKey(name) === trKey(province.il) || trKey(name) === `${trKey(province.il)}merkez`) return findDistrict(province, 'Merkez');
  return null;
}

const chainCafes = cafes.elements.filter((e) => chainOf(e.tags ?? {}));
const stats = { total: pois.elements.length + chainCafes.length, unusable: 0, unnamedMall: 0, seed: 0, noProvince: 0, duplicate: 0, noDistrict: 0, photos: 0 };
const candidates = [];
for (const e of [...pois.elements, ...chainCafes]) {
  const t = e.tags ?? {};
  const key = `${e.type[0]}${e.id}`;
  const cafe = t.amenity === 'cafe';
  const category = cafe ? 'kafe' : t.shop === 'mall' ? 'avm' : 'cami';
  const name = (t['name:tr'] || t.name || (cafe ? chainOf(t) : '')).replace(/\s+/g, ' ').trim().slice(0, 60);
  const lat = e.lat ?? e.center?.lat;
  const lng = e.lon ?? e.center?.lon;
  if (unusable(t)) { stats.unusable++; continue; }
  if (category === 'avm' && !name) { stats.unnamedMall++; continue; }
  if (seedOsm.has(key)) { stats.seed++; continue; }
  const province = findProvince((cafe ? ilCafe : il)[key]);
  if (!province || lat == null) { stats.noProvince++; continue; }
  const district = districtOf(province, (cafe ? ilceCafe : ilce)[key]);
  if (!district) stats.noDistrict++;
  // Kafelere fotoğraf yok: Commons'ta şubenin değil markanın görseli var
  const c = cafe ? null : commons[fileOf(t)];
  const photo = c ? { ...c, url: c.url.split('?')[0] } : null;
  candidates.push({
    id: `osm-${key}`, name: name || 'Cami', category, chain: cafe ? chainOf(t) : null, province: province.il, district,
    lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, photo,
    quality: (name ? 4 : 0) + (photo ? 2 : 0) + (e.type === 'node' ? 0 : 1),
  });
}

// İlçe sınırı Overpass'ta eksik/bozuk olan kayıtlar (ör. Konya, Kayseri'nin bazı kısımları): aynı ildeki en yakın 5
// ilçesi bilinen kaydın çoğunluk ilçesi (aynı sınırın içindeki komşular)
const byProvince = new Map();
for (const p of candidates) if (p.district) {
  if (!byProvince.has(p.province)) byProvince.set(p.province, []);
  byProvince.get(p.province).push(p);
}
for (const p of candidates) {
  if (p.district) continue;
  const near = (byProvince.get(p.province) ?? [])
    .map((q) => [(q.lat - p.lat) ** 2 + ((q.lng - p.lng) * Math.cos((p.lat * Math.PI) / 180)) ** 2, q.district])
    .sort((a, b) => a[0] - b[0])
    .slice(0, 5);
  const votes = {};
  for (const [, d] of near) votes[d] = (votes[d] ?? 0) + 1;
  p.district = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  stats.districtFromNeighbours = (stats.districtFromNeighbours ?? 0) + 1;
}

// Aynı caminin/şubenin nokta + alan kopyaları: 30 m içinde aynı türden (kafede aynı zincirden) daha nitelikli kayıt varsa atlanır
const meters = (a, b) => {
  const k = Math.PI / 180;
  const x = (b.lng - a.lng) * k * Math.cos(((a.lat + b.lat) / 2) * k);
  return Math.hypot(x, (b.lat - a.lat) * k) * 6371000;
};
const grid = new Map();
const cell = (lat, lng) => `${Math.floor(lat * 1000)}:${Math.floor(lng * 1000)}`;
const kept = [];
for (const p of candidates.sort((a, b) => b.quality - a.quality || a.id.localeCompare(b.id))) {
  const [cy, cx] = [Math.floor(p.lat * 1000), Math.floor(p.lng * 1000)];
  let dup = false;
  for (let dy = -1; dy <= 1 && !dup; dy++) for (let dx = -1; dx <= 1 && !dup; dx++) {
    dup = (grid.get(`${cy + dy}:${cx + dx}`) ?? []).some((q) => sameKind(p, q) && meters(p, q) <= 30);
  }
  if (dup) { stats.duplicate++; continue; }
  const k = cell(p.lat, p.lng);
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(p);
  kept.push(p);
  if (p.photo) stats.photos++;
}

kept.sort((a, b) => a.id.localeCompare(b.id));
const rows = kept.map((p) => JSON.stringify([p.id, p.name, p.category, p.province, p.district, p.lat, p.lng, p.photo]));
const header = {
  source: '© OpenStreetMap katkıcıları (ODbL) — https://www.openstreetmap.org/copyright; fotoğraflar Wikimedia Commons',
  timestamp: pois.osm3s?.timestamp_osm_base ?? null,
  fields: ['id', 'name', 'category', 'province', 'district', 'lat', 'lng', 'photo'],
};
writeFileSync(OUT, `${JSON.stringify(header).slice(0, -1)},"rows":[\n${rows.join(',\n')}\n]}\n`);
const count = (c) => kept.filter((p) => p.category === c).length;
console.log({ ...stats, written: kept.length, cami: count('cami'), avm: count('avm'), kafe: count('kafe') });
