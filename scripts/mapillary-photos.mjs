/**
 * server/osm-places.json'daki fotoğrafsız mekanlara Mapillary sokak fotoğrafı seçer (GitHub Actions, OSM içe
 * aktarmasından sonra).
 *
 * Görseller Mapillary'nin kapsama karolarından bulunur (vektör karo, z14: her görselin kimliği, konumu, yönü, tarihi,
 * 360° olup olmadığı; 17 haneli kimlikler kayıpsız okunur: scripts/mvt.mjs). Graph API'nin konum (bbox) araması uygulama anahtarlarıyla boş döndüğü için kullanılmaz.
 * Seçim: server/mapillary.js → pickImage (mekana dönük, yakın, 360° değil, yeni). Seçilen görsel Graph API'den
 * doğrulanır (uygulamanın gösterirken kullandığı uç) ve yazarı alınır. Dosyaya yalnızca kimlik + yazar + lisans yazılır.
 *
 *   MAPILLARY_TOKEN=MLY|… node scripts/mapillary-photos.mjs [önceki-osm-places.json]
 *   MAPILLARY_SAMPLE=200 → deneme: İstanbul/Ankara/İzmir'den 200 mekan, dosya yazılmaz
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { decodePoints } from './mvt.mjs';
import { MAPILLARY_GRAPH, mapillaryCredit, pickImage } from '../server/mapillary.js';

const token = process.env.MAPILLARY_TOKEN;
if (!token) {
  console.warn('[mapillary] MAPILLARY_TOKEN tanımlı değil: fotoğraf seçimi atlandı');
  process.exit(0);
}
const FILE = new URL('../server/osm-places.json', import.meta.url);
const previousFile = process.argv[2];
const SAMPLE = Number(process.env.MAPILLARY_SAMPLE) || 0;
const CONCURRENCY = 6;
const Z = 14;
const TILE_URL = (x, y) => `https://tiles.mapillary.com/maps/vtp/mly1_public/2/${Z}/${x}/${y}?access_token=${encodeURIComponent(token)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hide = (s) => String(s).replace(/access_token=[^&\s"]+/g, 'access_token=***');

const { rows, ...header } = JSON.parse(readFileSync(FILE, 'utf8'));
const previous = new Map();
if (previousFile && existsSync(previousFile)) {
  for (const r of JSON.parse(readFileSync(previousFile, 'utf8')).rows ?? []) if (r[7]?.source === 'mapillary') previous.set(r[0], r[7]);
}

/** z14 karo koordinatı */
function tileOf(lat, lng) {
  const n = 2 ** Z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [x, y];
}

const http = {};
let logged = 0;
async function get(url, opts = {}, parse = 'json') {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(30000) });
      http[res.status] = (http[res.status] ?? 0) + 1;
      if (res.ok) return parse === 'json' ? await res.json() : new Uint8Array(await res.arrayBuffer());
      const body = await res.text();
      if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`Mapillary erişim anahtarı reddedildi (${res.status}): ${hide(body).slice(0, 200)}`), { fatal: true });
      if (res.status === 404) return null; // karoda görsel yok
      if (logged++ < 5) console.warn(`[mapillary] ${res.status} ${hide(url).slice(0, 120)}: ${hide(body).slice(0, 200)}`);
      if (res.status !== 429 && res.status < 500) return undefined;
    } catch (e) {
      if (e.fatal) throw e;
      if (logged++ < 5) console.warn(`[mapillary] ağ hatası: ${e.message}`);
    }
    await sleep(attempt * 5000);
  }
  return undefined; // hata
}

/** Karodaki görseller → pickImage biçimi; null: karo boş, undefined: hata */
async function tileImages(x, y) {
  const buf = await get(TILE_URL(x, y), {}, 'bytes');
  if (!buf) return buf;
  let points;
  try {
    // Kimlikler 17 haneye ulaşır: kayıpsız çözümleyici (mvt.mjs); bozuk karo bütün çalıştırmayı durdurmaz
    points = decodePoints(buf, 'image', x, y, Z);
  } catch (e) {
    if (logged++ < 5) console.warn(`[mapillary] karo ${x}/${y} çözümlenemedi: ${e.message}`);
    return undefined;
  }
  return points.map(({ lng, lat, props: p }) => ({
    id: String(p.id), geometry: { coordinates: [lng, lat] }, compass_angle: p.compass_angle, captured_at: p.captured_at, is_pano: Boolean(p.is_pano),
  }));
}

/** Seçilen görsel uygulamanın kullandığı Graph API ucundan alınabiliyor mu; yazarı */
async function verify(id) {
  const d = await get(`${MAPILLARY_GRAPH}/${id}?fields=id,creator,thumb_256_url`, { headers: { Authorization: `OAuth ${token}` } });
  if (!d?.thumb_256_url) return undefined;
  return d.creator?.username ?? null;
}

// Deneme modunda referans karolar: Berlin (çok yoğun), Taksim, Kızılay
if (SAMPLE) {
  for (const [name, lat, lng] of [['Berlin', 52.52, 13.405], ['Taksim', 41.0369, 28.985], ['Kızılay', 39.9208, 32.8541]]) {
    const [x, y] = tileOf(lat, lng);
    const imgs = await tileImages(x, y);
    console.log(`[mapillary] deneme karo ${name} (${x}/${y}): ${imgs === undefined ? 'HATA' : imgs === null ? 'boş (404)' : `${imgs.length} görsel`}`);
    if (imgs?.length) console.log(`[mapillary]   doğrulama ${imgs[0].id}: ${(await verify(imgs[0].id)) === undefined ? 'BAŞARISIZ' : 'tamam'}`);
  }
}

const stats = { candidates: 0, reused: 0, found: 0, none: 0, emptyTile: 0, failed: 0, unverified: 0, tiles: 0 };
let todo = rows.map((r, i) => [r, i]).filter(([r]) => !r[7]);
if (SAMPLE) {
  const byType = {};
  for (const t of todo) (byType[t[0][2]] ??= []).push(t);
  const per = Math.ceil(SAMPLE / Object.keys(byType).length);
  todo = Object.values(byType).flatMap((list) => list.filter(([r]) => ['İstanbul', 'Ankara', 'İzmir'].includes(r[3])).slice(0, per));
}
stats.candidates = todo.length;

// Önce önceki seçimler; kalanlar karolara gruplanır (bir karo bir kez indirilir)
const byTile = new Map();
for (const [r, i] of todo) {
  if (previous.has(r[0])) {
    rows[i] = [...r.slice(0, 7), previous.get(r[0])];
    stats.reused++;
    continue;
  }
  const key = tileOf(r[5], r[6]).join('/');
  if (!byTile.has(key)) byTile.set(key, []);
  byTile.get(key).push([r, i]);
}
const tiles = [...byTile.entries()];
stats.tiles = tiles.length;
let next = 0;
let done = 0;
async function worker() {
  while (next < tiles.length) {
    const [key, list] = tiles[next++];
    const [x, y] = key.split('/').map(Number);
    const images = await tileImages(x, y);
    for (const [r, i] of list) {
      if (images === undefined) { stats.failed++; continue; }
      if (!images?.length) { stats.emptyTile++; continue; }
      const place = { id: r[0], category: r[2], lat: r[5], lng: r[6] };
      const pick = pickImage(place, images);
      if (!pick) { stats.none++; continue; }
      const author = await verify(pick.id);
      if (author === undefined) { stats.unverified++; continue; }
      rows[i] = [...r.slice(0, 7), mapillaryCredit(pick.id, author)];
      stats.found++;
    }
    if (++done % 500 === 0) console.log(`[mapillary] ${done}/${tiles.length} karo`, stats);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log('[mapillary] HTTP durumları:', http);

if (SAMPLE) {
  console.log(`[mapillary] DENEME (${todo.length} mekan) — dosya yazılmadı`, stats);
  process.exit(0);
}
header.source = `${header.source}; sokak fotoğrafları Mapillary (CC BY-SA 4.0)`.replace(/(; sokak fotoğrafları Mapillary \(CC BY-SA 4\.0\))+/, '; sokak fotoğrafları Mapillary (CC BY-SA 4.0)');
header.stats = { ...header.stats, mapillary: stats };
writeFileSync(FILE, `${JSON.stringify(header).slice(0, -1)},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`);
console.log('[mapillary] bitti', stats, `→ ${rows.filter((r) => r[7]?.source === 'mapillary').length} mekanda Mapillary fotoğrafı`);
