/**
 * Overpass "out geom" ile indirilen idari sınır ilişkilerinden (il: admin_level=4, ilçe: admin_level=6) nokta → il/ilçe
 * bulucu. Overpass'ın alan (area) sorgularına gerek kalmaz: on binlerce kaydı il il / ilçe ilçe sunucuda aramak genel
 * sunucularda zaman aşımına düşüyordu (scripts/import-osm-places.mjs).
 *
 * Nokta-çokgen: ışın atma (çift-tek kuralı) ilişkinin tüm dış/iç yol parçaları üzerinde — halkaları birleştirmeye gerek
 * yok (parçalar birlikte kapalı halkalar oluşturur). Hız için parçalar enlem bantlarına dağıtılır.
 */
const BAND = 0.02; // derece

/** Overpass ilişkisi (members[].geometry) → { name, tags, bbox, bands } ya da geometri yoksa null */
export function polygonOf(rel) {
  const bands = new Map();
  let [s, w, n, e] = [90, 180, -90, -180];
  let count = 0;
  for (const m of rel.members ?? []) {
    if (m.type !== 'way' || !m.geometry || (m.role !== 'outer' && m.role !== 'inner' && m.role !== '')) continue;
    const g = m.geometry;
    for (let i = 1; i < g.length; i++) {
      const a = g[i - 1];
      const b = g[i];
      if (!a || !b) continue;
      const seg = [a.lon, a.lat, b.lon, b.lat];
      const lo = Math.floor(Math.min(a.lat, b.lat) / BAND);
      const hi = Math.floor(Math.max(a.lat, b.lat) / BAND);
      for (let k = lo; k <= hi; k++) {
        if (!bands.has(k)) bands.set(k, []);
        bands.get(k).push(seg);
      }
      s = Math.min(s, a.lat, b.lat); n = Math.max(n, a.lat, b.lat);
      w = Math.min(w, a.lon, b.lon); e = Math.max(e, a.lon, b.lon);
      count++;
    }
  }
  if (!count) return null;
  return { id: rel.id, name: rel.tags?.['name:tr'] || rel.tags?.name || null, tags: rel.tags ?? {}, bbox: [s, w, n, e], bands };
}

export function contains(poly, lat, lng) {
  const [s, w, n, e] = poly.bbox;
  if (lat < s || lat > n || lng < w || lng > e) return false;
  let inside = false;
  for (const [x1, y1, x2, y2] of poly.bands.get(Math.floor(lat / BAND)) ?? []) {
    if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}

/** il ve ilçe ilişkileri → (lat, lng) → { il, ilce } (bulunamayan null) */
export function createLocator(provinceRels, districtRels) {
  const provinces = provinceRels.map(polygonOf).filter(Boolean);
  const districts = districtRels.map(polygonOf).filter(Boolean);
  const first = (list, lat, lng) => list.find((p) => contains(p, lat, lng))?.name ?? null;
  return (lat, lng) => ({ il: first(provinces, lat, lng), ilce: first(districts, lat, lng) });
}
