import type { PhotoCredit, Place, PlaceStats, PlaceStatus, ToiletCategory } from '../types';

/** GET /api/places?compact=1 yanıtı (server/routes/places.js listPlaces) */
export interface CompactPlaces {
  fields: string[];
  defaults: { stats: Record<string, PlaceStats>; status: PlaceStatus };
  /** OSM dışı mekanlar ve oy/bildirim/favori almış OSM mekanları: tam nesne (aynı kimlikli satırın yerine geçer) */
  places: Place[];
  /** Düzenlenmemiş OSM kayıtları: [id, name, category, province, district, lat, lng, photoCredit] */
  rows: [string, string, ToiletCategory, string | null, string | null, number, number, PhotoCredit | null][];
}

export const COMPACT_FIELDS = ['id', 'name', 'category', 'province', 'district', 'lat', 'lng', 'photoCredit'];

/** Kompakt yanıtı tam Place listesine açar; satırların diğer alanları OSM kaydının varsayılanlarıdır */
export function expandPlaces(r: CompactPlaces): Place[] {
  if (r.fields.join() !== COMPACT_FIELDS.join()) throw new Error('Mekan listesi biçimi tanınmadı. Sayfayı yenileyin.');
  const out = r.places.slice();
  const full = new Set(r.places.map((p) => p.id));
  for (const [id, name, category, province, district, lat, lng, photoCredit] of r.rows) {
    if (full.has(id)) continue;
    out.push({
      id, name, category, province, district, lat, lng, photoCredit,
      address: null,
      hasPhoto: Boolean(photoCredit),
      hours: null,
      accessible: false,
      babyChanging: false,
      toiletType: null,
      publicAccess: category !== 'kafe',
      source: 'osm',
      createdAt: '',
      closedAt: null,
      stats: r.defaults.stats[category],
      status: r.defaults.status,
      isFavorite: false,
      myVote: null,
    });
  }
  return out;
}
