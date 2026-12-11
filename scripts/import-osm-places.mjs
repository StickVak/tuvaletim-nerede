/**
 * Türkiye geneli AVM'leri, Starbucks şubelerini, umumi (belediye) tuvaletleri ve seyreltilmiş camileri OpenStreetMap'ten
 * içe aktarır → server/osm-places.json (GitHub Actions: .github/workflows/osm-import.yml)
 *
 *   NODE_USE_ENV_PROXY=1 node scripts/import-osm-places.mjs [önbellek-klasörü] [--cami-km=1]
 *
 * Camiler (on binlerce) seyreltilir: --cami-km kenarlı kare ızgarada her karede en fazla bir cami kalır (varsayılan
 * 1 km); karedeki en belirgin cami seçilir (adı, fotoğrafı, bina olarak çizilmiş olması). Böylece şehirde her yerden
 * ~1 km içinde bir cami bulunur ama her mahalle mescidi listelenmez. Çıktı başlığındaki stats.camiByKm farklı kare
 * boyutlarında kaç cami kalacağını gösterir.
 *
 * Adımlar (her biri önbellek klasörüne yazılır; dosya varsa yeniden indirilmez — tazelemek için klasörü silin):
 *   1. kutu-<tür>.json   Overpass, tür tür: AVM, Starbucks, tuvalet (amenity=toilets), cami (Türkiye'yi çevreleyen kutu)
 *   2. sinir-il.json / sinir-ilce.json   il (admin_level=4) ve ilçe (admin_level=6) sınırları; il/ilçe yerelde bulunur
 *   3. wikidata.json   Wikidata P18 görseli — yalnızca öğe gerçekten cami / AVM ise (yanlış bağlantılı görsel girmesin)
 *   4. commons.json   Wikimedia Commons: küçük resim adresi + yazar + lisans (atıf için)
 *
 * Eleme: harabe/terk edilmiş/özel erişimli kayıtlar, adı olmayan AVM'ler (çoğu pasaj/çarşı), yalnızca müşteriye açık
 * tuvaletler, seed-places.json'da zaten olan ya da seed'deki aynı türden bir mekana çok yakın kayıtlar, aynı caminin hem
 * nokta hem alan olarak çizilmiş kopyaları (30 m).
 * Veri © OpenStreetMap katkıcıları (ODbL); görseller Wikimedia Commons'taki özgür lisanslarıyla.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { findDistrict, findProvince, trKey } from '../server/turkey.js';
import { chainOf, sameKind } from '../server/cafeChains.js';
import { createLocator } from './osm-boundaries.mjs';

const cache = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '.osm-cache';
const CAMI_KM = Number(process.argv.find((a) => a.startsWith('--cami-km='))?.split('=')[1] ?? 1);
if (!(CAMI_KM >= 0)) throw new Error('--cami-km 0 ya da pozitif olmalı (0: seyreltme yok)');
mkdirSync(cache, { recursive: true });
const OUT = new URL('../server/osm-places.json', import.meta.url);
const SEED = new URL('../server/seed-places.json', import.meta.url);
// Sorgular Türkiye'yi çevreleyen kutuyla yapılır (alan/area veritabanı gerekmez): her genel sunucu çalıştırabilir.
// Kutudaki komşu ülke kayıtları, Türkiye'deki hiçbir ilin sınırına düşmediği için elenir.
const OVERPASS = [
  'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const ROUNDS = 8; // sunucular meşgulse (502/504/429) artan beklemeyle yeniden denenir (toplam ~1 saat)
const QUERY_TIMEOUT_S = 1800; // büyük sorgular yanıtın ilk baytından önce dakikalarca sürer (fetch 5 dk'da keser)
const UA = 'osm-poi-import/1.0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BBOX = '(35.8,25.6,42.2,44.9)'; // güney, batı, kuzey, doğu
// Türler ayrı ayrı sorgulanır (tek dev sorgu genel sunucularda zaman aşımına düşer) ve ayrı önbelleklenir: yarıda kalan
// bir çalıştırma, tamamlanan türleri yeniden indirmez. Starbucks: ad/marka/marka Wikidata'sı (Q37158).
const TYPES = {
  avm: (a) => `nwr${a}["shop"="mall"];`,
  starbucks: (a) => `nwr${a}["amenity"="cafe"][~"^(name|brand|brand:wikidata|name:en)$"~"starbucks|Q37158",i];`,
  tuvalet: (a) => `nwr${a}["amenity"="toilets"];`,
  cami: (a) => `nwr${a}["amenity"="place_of_worship"]["religion"="muslim"];`,
};

async function cached(name, load) {
  const file = join(cache, name);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  const data = await load();
  writeFileSync(file, JSON.stringify(data));
  return data;
}

const run = promisify(execFile);

/** Tek Overpass isteği curl ile (uzun zaman aşımı, HTTPS_PROXY'ye uyar) → { status, text } */
async function post(url, query) {
  const qf = join(cache, `.query-${process.pid}.txt`);
  const of = join(cache, `.out-${process.pid}.json`);
  writeFileSync(qf, query);
  try {
    const { stdout } = await run('curl', ['-sS', '--max-time', String(QUERY_TIMEOUT_S + 120), '-A', UA, '-o', of, '-w', '%{http_code}',
      '--data-urlencode', `data@${qf}`, url], { maxBuffer: 1 << 20 });
    return { status: Number(stdout.trim()), text: existsSync(of) ? readFileSync(of, 'utf8') : '' };
  } finally {
    rmSync(qf, { force: true });
    rmSync(of, { force: true });
  }
}

const plainText = (t) => t.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').slice(0, 200);

/** valid: sonucu kabul et; değilse sıradaki sunucu (alan veritabanı eski bir sunucu hata vermeden boş döner) */
async function overpass(query, valid = (d) => d.elements.length > 0) {
  for (let round = 1; round <= ROUNDS; round++) {
    for (const url of OVERPASS) {
      const t0 = Date.now();
      try {
        const { status, text } = await post(url, query);
        const took = `${Math.round((Date.now() - t0) / 1000)} sn`;
        if (status !== 200) {
          console.warn(`[overpass] ${url} → ${status} (${took}) ${plainText(text)}`);
          continue;
        }
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          console.warn(`[overpass] ${url} → JSON değil (${took}): ${plainText(text)}`);
          continue;
        }
        if (data.remark && /runtime error|timed out|out of memory/i.test(data.remark)) {
          console.warn(`[overpass] ${url} → sunucu hatası (${took}): ${data.remark.slice(0, 200)}`);
          continue;
        }
        if (valid(data)) {
          console.log(`[overpass] ${url} → ${data.elements.length} öğe (${took})`);
          return data;
        }
        console.warn(`[overpass] ${url} → boş sonuç (alan veritabanı: ${data.osm3s?.timestamp_areas_base ?? '?'})`);
      } catch (e) {
        console.warn(`[overpass] ${url} → ${String(e.stderr || e.message).trim().slice(0, 200)}`);
      }
    }
    if (round < ROUNDS) {
      const wait = Math.min(round * 2, 10);
      console.warn(`[overpass] sunucular meşgul; ${wait} dk sonra yeniden denenecek (${round}/${ROUNDS})`);
      await sleep(wait * 60_000);
    }
  }
  throw new Error('Overpass sunucularına ulaşılamadı');
}


const pois = { elements: [], osm3s: null };
for (const [type, select] of Object.entries(TYPES)) {
  console.log(`[osm] ${type}: kayıtlar`);
  const part = await cached(`kutu-${type}.json`, () => overpass(`[out:json][timeout:${QUERY_TIMEOUT_S}];(${select(BBOX)});out center tags;`));
  pois.elements.push(...part.elements);
  pois.osm3s ??= part.osm3s;
  console.log(`[osm] ${type}: ${part.elements.length} kayıt`);
}

// İl ve ilçe sınırları bir kez indirilir; her kaydın il/ilçesi yerelde nokta-çokgen ile bulunur (osm-boundaries.mjs)
console.log('[osm] il sınırları');
const ilSinir = await cached('sinir-il.json', () =>
  overpass(`[out:json][timeout:${QUERY_TIMEOUT_S}];rel${BBOX}["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"~"^TR-"];out geom;`, (d) => d.elements.length >= 81));
console.log('[osm] ilçe sınırları');
const ilceSinir = await cached('sinir-ilce.json', () =>
  overpass(`[out:json][timeout:${QUERY_TIMEOUT_S}];rel${BBOX}["boundary"="administrative"]["admin_level"="6"];out geom;`, (d) => d.elements.length >= 900));
const locate = createLocator(ilSinir.elements, ilceSinir.elements);
console.log(`[osm] ${ilSinir.elements.length} il, ${ilceSinir.elements.length} ilçe sınırı`);

/** OSM etiketleri → uygulamadaki tür (cami | avm | kafe | belediye) ya da null (alınmaz) */
function kindOf(t) {
  if (t.amenity === 'place_of_worship') return 'cami';
  if (t.shop === 'mall') return 'avm';
  if (t.amenity === 'cafe') return chainOf(t) === 'Starbucks' ? 'kafe' : null;
  if (t.amenity === 'toilets') return 'belediye';
  return null;
}

const wikidata = await cached('wikidata.json', async () => {
  // Fotoğraf yalnızca cami ve AVM'lere (kafe şubesi ve tuvalet için Commons görseli genelde markanın/başka yerin)
  const ids = [...new Set(pois.elements.filter((e) => kindOf(e.tags ?? {}) === 'cami' || kindOf(e.tags ?? {}) === 'avm').map((e) => e.tags?.wikidata).filter((q) => /^Q\d+$/.test(q ?? '')))];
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
  if (kindOf(t) !== 'cami' && kindOf(t) !== 'avm') return null;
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
  ['private', 'no'].includes(t.access) || Object.keys(t).some((k) => /^(abandoned|disused|was|razed|demolished):/.test(k)) ||
  // tuvalet: yalnızca müşterilere / izinle açık olanlar umumi değildir
  (t.amenity === 'toilets' && ['customers', 'permit', 'permissive_customers'].includes(t.access));

/** OSM ilçe sınırının adı → listedeki ilçe ("Bolu" ilçesi = merkez ilçe, listede "Merkez") */
function districtOf(province, name) {
  if (!province || !name) return null;
  const direct = findDistrict(province, name) ?? findDistrict(province, name.replace(/\s+(ilçesi|merkez)$/i, ''));
  if (direct) return direct;
  if (trKey(name) === trKey(province.il) || trKey(name) === `${trKey(province.il)}merkez`) return findDistrict(province, 'Merkez');
  return null;
}

const stats = { total: pois.elements.length, otherCafe: 0, unusable: 0, unnamedMall: 0, seed: 0, noProvince: 0, duplicate: 0, nearSeed: 0, noDistrict: 0, photos: 0 };
const DEFAULT_NAME = { cami: 'Cami', kafe: 'Starbucks', belediye: 'Umumi Tuvalet' };
const candidates = [];
for (const e of pois.elements) {
  const t = e.tags ?? {};
  const key = `${e.type[0]}${e.id}`;
  const category = kindOf(t);
  if (!category) { stats.otherCafe++; continue; }
  const cafe = category === 'kafe';
  const name = (cafe ? 'Starbucks' : t['name:tr'] || t.name || DEFAULT_NAME[category] || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const lat = e.lat ?? e.center?.lat;
  const lng = e.lon ?? e.center?.lon;
  if (unusable(t)) { stats.unusable++; continue; }
  if (category === 'avm' && !(t['name:tr'] || t.name)) { stats.unnamedMall++; continue; }
  if (seedOsm.has(key)) { stats.seed++; continue; }
  if (lat == null) { stats.noProvince++; continue; }
  const where = locate(lat, lng);
  const province = findProvince(where.il);
  if (!province) { stats.noProvince++; continue; }
  const district = districtOf(province, where.ilce);
  if (!district) stats.noDistrict++;
  // Kafelere fotoğraf yok: Commons'ta şubenin değil markanın görseli var
  const c = commons[fileOf(t)];
  const photo = c ? { ...c, url: c.url.split('?')[0] } : null;
  candidates.push({
    id: `osm-${key}`, name, category, chain: cafe ? 'Starbucks' : null, province: province.il, district,
    lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, photo,
    // belirgin cami: adı, fotoğrafı (Wikidata/Commons), bina olarak çizilmiş olması, tarihi/Wikipedia kaydı
    quality: (t['name:tr'] || t.name ? 4 : 0) + (photo ? 3 : 0) + (e.type === 'node' ? 0 : 1) + (t.wikipedia || t.wikidata || t.historic ? 2 : 0),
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

// Seed'de (İzmir başlangıç verisi) aynı türden bir mekana çok yakın OSM kayıtları: aynı yer, eklenmez
const seedPlaces = JSON.parse(readFileSync(SEED, 'utf8'));
const RADIUS = { avm: 150, cami: 40, kafe: 40, belediye: 30 };
const afterSeed = kept.filter((p) => {
  const dup = seedPlaces.some((q) => sameKind(p, q) && meters(p, q) <= (RADIUS[p.category] ?? 40));
  if (dup) stats.nearSeed++;
  return !dup;
});

/** Camileri seyreltir: km kenarlı karelerde en belirgin bir cami (0: hepsi) */
function thinMosques(list, km) {
  if (!km) return list;
  const step = km / 111.32; // derece (enlem)
  const best = new Map();
  for (const p of list) {
    if (p.category !== 'cami') continue;
    const k = `${Math.floor(p.lat / step)}:${Math.floor((p.lng * Math.cos((p.lat * Math.PI) / 180)) / step)}`;
    const cur = best.get(k);
    if (!cur || p.quality > cur.quality || (p.quality === cur.quality && p.id < cur.id)) best.set(k, p);
  }
  const keep = new Set(best.values());
  return list.filter((p) => p.category !== 'cami' || keep.has(p));
}
stats.camiAll = afterSeed.filter((p) => p.category === 'cami').length;
stats.camiByKm = Object.fromEntries([0.5, 1, 2, 3, 5].map((km) => [km, thinMosques(afterSeed, km).filter((p) => p.category === 'cami').length]));
const final = thinMosques(afterSeed, CAMI_KM);
kept.length = 0;
kept.push(...final);
kept.sort((a, b) => a.id.localeCompare(b.id));
const rows = kept.map((p) => JSON.stringify([p.id, p.name, p.category, p.province, p.district, p.lat, p.lng, p.photo]));
const count = (c) => kept.filter((p) => p.category === c).length;
const header = {
  source: '© OpenStreetMap katkıcıları (ODbL) — https://www.openstreetmap.org/copyright; fotoğraflar Wikimedia Commons',
  timestamp: pois.osm3s?.timestamp_osm_base ?? null,
  camiKm: CAMI_KM,
  stats: { ...stats, written: kept.length, cami: count('cami'), avm: count('avm'), kafe: count('kafe'), belediye: count('belediye') },
  fields: ['id', 'name', 'category', 'province', 'district', 'lat', 'lng', 'photo'],
};
writeFileSync(OUT, `${JSON.stringify(header).slice(0, -1)},"rows":[\n${rows.join(',\n')}\n]}\n`);
console.log(header.stats);
