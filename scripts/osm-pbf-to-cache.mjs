/**
 * Geofabrik Türkiye özütünden (osmium ile süzülüp GeoJSONSeq'e çevrilmiş) içe aktarma önbelleğini üretir:
 *   .osm-cache/kutu-<tür>.json, sinir-il.json, sinir-ilce.json   (Overpass yanıtlarıyla aynı biçim)
 * Böylece scripts/import-osm-places.mjs yoğun genel Overpass sunucularına hiç gitmez (dakikalar yerine saatler süren,
 * zaman aşımına düşen sorgular). Akış: .github/workflows/osm-import.yml
 *
 *   osmium tags-filter turkey-latest.osm.pbf nwr/amenity=place_of_worship,toilets,cafe nwr/shop=mall r/boundary=administrative -o f.pbf
 *   osmium export f.pbf -f geojsonseq -a type,id -o f.geojsonseq
 *   node scripts/osm-pbf-to-cache.mjs f.geojsonseq .osm-cache [zaman-damgası]
 */
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [input, cache = '.osm-cache', timestamp = null] = process.argv.slice(2);
if (!input) {
  console.error('Kullanım: node scripts/osm-pbf-to-cache.mjs <f.geojsonseq> [önbellek] [zaman-damgası]');
  process.exit(1);
}
const BOX = { s: 35.8, w: 25.6, n: 42.2, e: 44.9 }; // import-osm-places.mjs BBOX ile aynı
const STARBUCKS = /starbucks|^Q37158$/i;

/** Etiketler → içe aktarma türü (import-osm-places.mjs TYPES ile aynı seçim) */
function typeOf(t) {
  if (t.shop === 'mall') return 'avm';
  if (t.amenity === 'toilets') return 'tuvalet';
  if (t.amenity === 'place_of_worship' && t.religion === 'muslim') return 'cami';
  if (t.amenity === 'cafe' && ['name', 'brand', 'brand:wikidata', 'name:en'].some((k) => STARBUCKS.test(t[k] ?? ''))) return 'starbucks';
  return null;
}

/** Herhangi bir geometrinin koordinat kutusunun ortası (Overpass "out center" gibi) */
function centerOf(geom) {
  let [s, w, n, e] = [90, 180, -90, -180];
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]);
    } else c.forEach(walk);
  };
  walk(geom.coordinates);
  return { lat: Math.round(((s + n) / 2) * 1e7) / 1e7, lon: Math.round(((w + e) / 2) * 1e7) / 1e7 };
}

/** (Multi)Polygon → Overpass "out geom" ilişkisi (üyeler: halka başına bir yol; ilki dış, gerisi iç) */
function relationOf(id, tags, geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  const members = [];
  for (const rings of polys) {
    rings.forEach((ring, i) => members.push({ type: 'way', role: i === 0 ? 'outer' : 'inner', geometry: ring.map(([lon, lat]) => ({ lat, lon })) }));
  }
  return { type: 'relation', id, tags, members };
}

const out = { avm: [], starbucks: [], tuvalet: [], cami: [] };
const il = [];
const ilce = [];
const seen = new Set();
const rl = createInterface({ input: createReadStream(input), crlfDelay: Infinity });
for await (const raw of rl) {
  const line = raw.replace(/^\x1e/, '').trim();
  if (!line) continue;
  const f = JSON.parse(line);
  if (!f.geometry) continue;
  const { '@type': type, '@id': id, ...tags } = f.properties ?? {};
  if (!type || id == null) continue;
  if (tags.boundary === 'administrative' && /Polygon$/.test(f.geometry.type) && type === 'relation') {
    if (tags.admin_level === '4' && /^TR-/.test(tags['ISO3166-2'] ?? '')) il.push(relationOf(id, tags, f.geometry));
    else if (tags.admin_level === '6') ilce.push(relationOf(id, tags, f.geometry));
    continue;
  }
  const kind = typeOf(tags);
  if (!kind) continue;
  const key = `${type[0]}${id}`;
  if (seen.has(key)) continue;
  const c = centerOf(f.geometry);
  if (c.lat < BOX.s || c.lat > BOX.n || c.lon < BOX.w || c.lon > BOX.e) continue;
  seen.add(key);
  out[kind].push(type === 'node' ? { type, id, lat: c.lat, lon: c.lon, tags } : { type, id, center: c, tags });
}

mkdirSync(cache, { recursive: true });
const osm3s = { timestamp_osm_base: timestamp };
for (const [kind, elements] of Object.entries(out)) writeFileSync(join(cache, `kutu-${kind}.json`), JSON.stringify({ elements, osm3s }));
writeFileSync(join(cache, 'sinir-il.json'), JSON.stringify({ elements: il }));
writeFileSync(join(cache, 'sinir-ilce.json'), JSON.stringify({ elements: ilce }));
console.log(`[pbf] ${Object.entries(out).map(([k, v]) => `${k}: ${v.length}`).join(', ')} · il sınırı: ${il.length}, ilçe sınırı: ${ilce.length}`);
