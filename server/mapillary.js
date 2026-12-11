/**
 * Mapillary (Meta) sokak fotoğrafları: Commons fotoğrafı olmayan OSM mekanlarına en uygun yakın sokak fotoğrafı.
 *
 * - Seçim içe aktarmada yapılır (scripts/mapillary-photos.mjs); veritabanında/statik dosyada yalnızca görselin kimliği,
 *   yazarı ve lisansı tutulur: { source: 'mapillary', id, author, page, license, licenseUrl }.
 * - Mapillary'nin görsel adresleri (fbcdn.net) imzalı ve süreli olduğundan saklanmaz: /api/places/:id/photo isteğinde
 *   kimlikten güncel adres alınır (Graph API) ve oraya yönlendirilir; adres yalıtım belleğinde 1 saat tutulur.
 * - Erişim anahtarı: MAPILLARY_TOKEN (mapillary.com → Developers → uygulama → Client Token, "MLY|…").
 * Fotoğraflar CC BY-SA 4.0; atıf (yazar + Mapillary) gösterilir.
 */
export const MAPILLARY_GRAPH = 'https://graph.mapillary.com';
export const MAPILLARY_LICENSE = { license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' };
/** Görsellerin sunulduğu adresler (CSP img-src; admin panelinin yönlendirme izni) */
export const MAPILLARY_IMAGE_HOSTS = ['https://*.fbcdn.net'];
export const MAPILLARY_ID_RE = /^\d{5,20}$/;
const IMAGE_URL_RE = /^https:\/\/[a-z0-9.-]+\.fbcdn\.net\//i;

export const mapillaryPage = (id) => `https://www.mapillary.com/app/?pKey=${id}`;

/** Mekan fotoğraf kaydı (photo_credit) */
export const mapillaryCredit = (id, author) => ({ source: 'mapillary', id: String(id), author: author || null, page: mapillaryPage(id), ...MAPILLARY_LICENSE });

/**
 * Görsel kimliği → güncel küçük resim adresi. token yoksa enabled: false (fotoğraf ucu 404 döner).
 * size: 'thumb' → 256 px (liste), diğer → 1024 px (ayrıntı).
 */
export function createMapillary({ token = null, fetchImpl = fetch, ttlMs = 60 * 60 * 1000, now = () => Date.now(), log = console } = {}) {
  const cache = new Map();
  return {
    enabled: Boolean(token),
    async thumb(id, size) {
      if (!token || !MAPILLARY_ID_RE.test(String(id))) return null;
      const field = size === 'thumb' ? 'thumb_256_url' : 'thumb_1024_url';
      const key = `${id}|${field}`;
      const hit = cache.get(key);
      if (hit && hit.exp > now()) return hit.url;
      try {
        const res = await fetchImpl(`${MAPILLARY_GRAPH}/${id}?fields=${field}`, {
          headers: { Authorization: `OAuth ${token}` },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) {
          log.warn?.(`[mapillary] ${id} → ${res.status}`);
          return null;
        }
        const url = (await res.json())?.[field];
        if (typeof url !== 'string' || !IMAGE_URL_RE.test(url)) return null;
        if (cache.size >= 5000) cache.delete(cache.keys().next().value);
        cache.set(key, { url, exp: now() + ttlMs });
        return url;
      } catch (e) {
        log.warn?.(`[mapillary] ${id} → ${e.message}`);
        return null;
      }
    },
  };
}

// ---------------------------------------------------------------- seçim (içe aktarma)

/** Mekan türüne göre aranacak yarıçap (m): AVM geniş bina, fotoğraflar caddeden */
export const SEARCH_RADIUS = { avm: 150, cami: 60, kafe: 40, belediye: 40 };
const FACING_DEG = 50; // kamera mekana bu açı içinde bakmalı
const NEAR_M = 8; // bu kadar yakınsa bakış yönü önemsiz

const meters = (a, b) => {
  const k = Math.PI / 180;
  const x = (b.lng - a.lng) * k * Math.cos(((a.lat + b.lat) / 2) * k);
  return Math.hypot(x, (b.lat - a.lat) * k) * 6371000;
};
const bearing = (from, to) => {
  const k = Math.PI / 180;
  const y = Math.sin((to.lng - from.lng) * k) * Math.cos(to.lat * k);
  const x = Math.cos(from.lat * k) * Math.sin(to.lat * k) - Math.sin(from.lat * k) * Math.cos(to.lat * k) * Math.cos((to.lng - from.lng) * k);
  return (Math.atan2(y, x) / k + 360) % 360;
};

/** Mekan çevresindeki arama kutusu: "batı,güney,doğu,kuzey" (Graph API bbox) */
export function searchBox(place) {
  const r = SEARCH_RADIUS[place.category] ?? 50;
  const dLat = r / 111320;
  const dLng = r / (111320 * Math.cos((place.lat * Math.PI) / 180));
  const f = (n) => n.toFixed(6);
  return `${f(place.lng - dLng)},${f(place.lat - dLat)},${f(place.lng + dLng)},${f(place.lat + dLat)}`;
}

/**
 * Graph API görsel listesinden mekanı en iyi gösteren fotoğraf (ya da null): yarıçap içinde, 360° değil, kamera mekana
 * dönük (ya da çok yakın); puan = uzaklık + açı farkı + yaş (yeni fotoğraf yeğlenir).
 */
export function pickImage(place, images, nowMs = Date.now()) {
  const r = SEARCH_RADIUS[place.category] ?? 50;
  let best = null;
  for (const img of images ?? []) {
    if (img.is_pano || !MAPILLARY_ID_RE.test(String(img.id))) continue;
    const [lng, lat] = (img.computed_geometry ?? img.geometry)?.coordinates ?? [];
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;
    const pos = { lat, lng };
    const d = meters(pos, place);
    if (d > r) continue;
    const angle = img.computed_compass_angle ?? img.compass_angle;
    const diff = typeof angle === 'number' ? Math.abs(((bearing(pos, place) - angle + 540) % 360) - 180) : 180;
    if (d > NEAR_M && diff > FACING_DEG) continue;
    const ageYears = img.captured_at ? Math.max(0, (nowMs - Number(img.captured_at)) / (365.25 * 86400e3)) : 10;
    const score = d / r + (d > NEAR_M ? diff / FACING_DEG : 0) + ageYears * 0.15;
    if (!best || score < best.score) best = { score, img };
  }
  return best ? mapillaryCredit(best.img.id, best.img.creator?.username) : null;
}
