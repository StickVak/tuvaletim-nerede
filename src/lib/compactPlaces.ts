import type { PhotoCredit, Place, PlaceStats, PlaceStatus, ToiletCategory } from '../types';
import { t } from './i18n.ts';

/** GET /api/places?compact=1 yanıtı (server/routes/places.js listPlaces) */
export interface CompactPlaces {
  fields: string[];
  defaults: { stats: Record<string, PlaceStats>; status: PlaceStatus };
  /** OSM dışı mekanlar ve oy/bildirim/favori almış OSM mekanları: tam nesne (aynı kimlikli satırın yerine geçer) */
  places: Place[];
  /** Düzenlenmemiş OSM kayıtları: [id, name, category, province, district, lat, lng, photoCredit] */
  rows?: CompactRow[];
  /** Cloudflare: satırlar yanıtta değil, bu statik dosyada (scripts/osm-static.mjs) — withRows() indirir */
  rowsUrl?: string;
  /** Statik dosyada olup gösterilmeyecek kimlikler (silinmiş / kalıcı kapalı OSM kayıtları) */
  hidden?: string[];
}

export type CompactRow = [string, string, ToiletCategory, string | null, string | null, number, number, PhotoCredit | null];

// Aynı dosya oturum boyunca bir kez indirilir (adı içerik özetidir, değişmez)
const rowFiles = new Map<string, Promise<CompactRow[]>>();

/** rowsUrl varsa satırları indirip yanıta ekler (tarayıcı önbelleği dosyayı süresiz tutar) */
export async function withRows(r: CompactPlaces, fetchImpl: typeof fetch = fetch): Promise<CompactPlaces> {
  if (r.rows || !r.rowsUrl) return r;
  const url = r.rowsUrl;
  if (!rowFiles.has(url)) {
    const p = fetchImpl(url, { credentials: 'same-origin' }).then(async (res) => {
      if (!res.ok) throw new Error(t('Mekan listesi yüklenemedi. Sayfayı yenileyin.'));
      return (await res.json()) as CompactRow[];
    });
    rowFiles.set(url, p);
    p.catch(() => rowFiles.delete(url)); // hata: sonraki denemede yeniden indir
  }
  return { ...r, rows: await rowFiles.get(url)! };
}

export const COMPACT_FIELDS = ['id', 'name', 'category', 'province', 'district', 'lat', 'lng', 'photoCredit'];

/** Kompakt yanıtı tam Place listesine açar; satırların diğer alanları OSM kaydının varsayılanlarıdır */
export function expandPlaces(r: CompactPlaces): Place[] {
  if (r.fields.join() !== COMPACT_FIELDS.join()) throw new Error(t('Mekan listesi biçimi tanınmadı. Sayfayı yenileyin.'));
  const out = r.places.slice();
  const skip = new Set([...r.places.map((p) => p.id), ...(r.hidden ?? [])]);
  for (const [id, name, category, province, district, lat, lng, photoCredit] of r.rows ?? []) {
    if (skip.has(id)) continue;
    out.push({
      id, name, category, province, district, lat, lng, photoCredit,
      address: null,
      hasPhoto: Boolean(photoCredit),
      hours: null,
      accessible: false,
      babyChanging: false,
      toiletType: null,
      publicAccess: null,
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
