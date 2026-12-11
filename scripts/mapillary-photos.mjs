/**
 * server/osm-places.json'daki fotoğrafsız mekanlara Mapillary sokak fotoğrafı seçer (GitHub Actions, OSM içe
 * aktarmasından sonra). Her mekan çevresindeki görseller sorulur; mekana dönük, yakın, 360° olmayan ve yeni olanı seçilir
 * (server/mapillary.js → pickImage). Dosyaya yalnızca görsel kimliği + yazar + lisans yazılır.
 *
 *   MAPILLARY_TOKEN=MLY|… node scripts/mapillary-photos.mjs [önceki-osm-places.json]
 *
 * önceki dosya verilirse aynı mekan için daha önce seçilmiş Mapillary fotoğrafı yeniden sorulmadan kullanılır.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { MAPILLARY_GRAPH, pickImage, searchBox } from '../server/mapillary.js';

const token = process.env.MAPILLARY_TOKEN;
if (!token) {
  console.warn('[mapillary] MAPILLARY_TOKEN tanımlı değil: fotoğraf seçimi atlandı');
  process.exit(0);
}
const FILE = new URL('../server/osm-places.json', import.meta.url);
const previousFile = process.argv[2];
const CONCURRENCY = 6;
const FIELDS = 'id,computed_geometry,geometry,compass_angle,computed_compass_angle,captured_at,creator,is_pano';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { rows, ...header } = JSON.parse(readFileSync(FILE, 'utf8'));
const previous = new Map();
if (previousFile && existsSync(previousFile)) {
  for (const r of JSON.parse(readFileSync(previousFile, 'utf8')).rows ?? []) if (r[7]?.source === 'mapillary') previous.set(r[0], r[7]);
}

async function search(place) {
  const url = `${MAPILLARY_GRAPH}/images?fields=${FIELDS}&bbox=${searchBox(place)}&limit=50`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { Authorization: `OAuth ${token}` }, signal: AbortSignal.timeout(20000) });
      if (res.ok) return (await res.json()).data ?? [];
      if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`Mapillary erişim anahtarı reddedildi (${res.status}): MAPILLARY_TOKEN'ı kontrol edin`), { fatal: true });
      if (res.status !== 429 && res.status < 500) return [];
    } catch (e) {
      if (e.fatal) throw e;
    }
    await sleep(attempt * 5000);
  }
  return null; // ağ/sunucu hatası: bu çalıştırmada fotoğrafsız kalır
}

const stats = { candidates: 0, reused: 0, found: 0, none: 0, failed: 0 };
const todo = rows.map((r, i) => [r, i]).filter(([r]) => !r[7]);
stats.candidates = todo.length;
let next = 0;
let done = 0;
async function worker() {
  while (next < todo.length) {
    const [r, i] = todo[next++];
    const place = { id: r[0], category: r[2], lat: r[5], lng: r[6] };
    if (previous.has(place.id)) {
      rows[i] = [...r.slice(0, 7), previous.get(place.id)];
      stats.reused++;
    } else {
      const images = await search(place);
      if (images === null) stats.failed++;
      else {
        const credit = pickImage(place, images);
        if (credit) {
          rows[i] = [...r.slice(0, 7), credit];
          stats.found++;
        } else stats.none++;
      }
    }
    if (++done % 1000 === 0) console.log(`[mapillary] ${done}/${todo.length}`, stats);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

header.source = `${header.source}; sokak fotoğrafları Mapillary (CC BY-SA 4.0)`.replace(/(; sokak fotoğrafları Mapillary \(CC BY-SA 4\.0\))+/, '; sokak fotoğrafları Mapillary (CC BY-SA 4.0)');
header.stats = { ...header.stats, mapillary: stats };
writeFileSync(FILE, `${JSON.stringify(header).slice(0, -1)},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`);
console.log('[mapillary] bitti', stats, `→ ${rows.filter((r) => r[7]?.source === 'mapillary').length} mekanda Mapillary fotoğrafı`);
