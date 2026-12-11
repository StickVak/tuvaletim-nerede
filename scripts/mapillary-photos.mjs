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
// Deneme: MAPILLARY_SAMPLE=200 → yalnızca ilk 200 fotoğrafsız mekan sorulur, dosya YAZILMAZ (yalnızca rapor)
const SAMPLE = Number(process.env.MAPILLARY_SAMPLE) || 0;
const FIELDS = 'id,computed_geometry,geometry,compass_angle,computed_compass_angle,captured_at,creator,is_pano';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { rows, ...header } = JSON.parse(readFileSync(FILE, 'utf8'));
const previous = new Map();
if (previousFile && existsSync(previousFile)) {
  for (const r of JSON.parse(readFileSync(previousFile, 'utf8')).rows ?? []) if (r[7]?.source === 'mapillary') previous.set(r[0], r[7]);
}

const http = {}; // durum kodu → sayı
let samples = 0; // ilk birkaç hata yanıtının gövdesi loglanır
const logBody = (label, text) => {
  if (samples++ < 5) console.warn(`[mapillary] ${label}: ${String(text).replace(/access_token=[^&\s"]+/g, 'access_token=***').slice(0, 300)}`);
};

async function search(place) {
  const url = `${MAPILLARY_GRAPH}/images?fields=${FIELDS}&bbox=${searchBox(place)}&limit=50`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { Authorization: `OAuth ${token}` }, signal: AbortSignal.timeout(20000) });
      http[res.status] = (http[res.status] ?? 0) + 1;
      if (res.ok) return (await res.json()).data ?? [];
      const body = await res.text();
      if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`Mapillary erişim anahtarı reddedildi (${res.status}): ${body.slice(0, 200)}`), { fatal: true });
      logBody(`${res.status} (${place.id})`, body);
      if (res.status !== 429 && res.status < 500) return null; // istek hatası: fotoğrafsız say, ama "yok" değil "hata" olarak
    } catch (e) {
      if (e.fatal) throw e;
      logBody(`ağ hatası (${place.id})`, e.message);
    }
    await sleep(attempt * 5000);
  }
  return null; // ağ/sunucu hatası: bu çalıştırmada fotoğrafsız kalır
}

// Deneme modunda referans aramaları: istek biçimi mi, kapsama mı (yanıt gövdesinin başı loglanır)
if (SAMPLE) {
  const probes = { Taksim: '28.980,41.030,28.990,41.040', Kizilay: '32.850,39.915,32.860,39.925', Berlin: '13.400,52.515,13.410,52.525' };
  for (const [name, bbox] of Object.entries(probes)) {
    for (const mode of ['başlık', 'adres']) {
      const q = `${MAPILLARY_GRAPH}/images?fields=id,computed_geometry,captured_at&bbox=${bbox}&limit=5${mode === 'adres' ? `&access_token=${encodeURIComponent(token)}` : ''}`;
      try {
        const res = await fetch(q, { headers: mode === 'başlık' ? { Authorization: `OAuth ${token}` } : {}, signal: AbortSignal.timeout(20000) });
        const text = await res.text();
        let n = '?';
        try { n = JSON.parse(text).data?.length ?? '-'; } catch { /* JSON değil */ }
        console.log(`[mapillary] deneme ${name} (anahtar ${mode}): ${res.status}, ${n} görsel · ${text.replace(/access_token=[^&"]+/g, '***').slice(0, 220)}`);
      } catch (e) {
        console.log(`[mapillary] deneme ${name} (anahtar ${mode}): ${e.message}`);
      }
    }
  }
}

const stats = { candidates: 0, reused: 0, found: 0, none: 0, empty: 0, failed: 0 };
let todo = rows.map((r, i) => [r, i]).filter(([r]) => !r[7]);
if (SAMPLE) {
  // Örnek: türlerden karışık (her türden eşit pay), büyük şehirlerden başlayarak
  const byType = {};
  for (const t of todo) (byType[t[0][2]] ??= []).push(t);
  const per = Math.ceil(SAMPLE / Object.keys(byType).length);
  todo = Object.values(byType).flatMap((list) => list.filter(([r]) => ['İstanbul', 'Ankara', 'İzmir'].includes(r[3])).slice(0, per));
}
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
      else if (!images.length) stats.empty++;
      else {
        const credit = pickImage(place, images);
        if (credit) {
          rows[i] = [...r.slice(0, 7), credit];
          stats.found++;
        } else {
          stats.none++; // görsel var ama hiçbiri uygun değil (uzak / ters yön / 360°)
          if (stats.none <= 3) console.log(`[mapillary] ${place.id} (${place.category}): ${images.length} görsel, uygun değil — örnek:`, JSON.stringify(images[0]).slice(0, 300));
        }
      }
    }
    if (++done % 1000 === 0) console.log(`[mapillary] ${done}/${todo.length}`, stats);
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
