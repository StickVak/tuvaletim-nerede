import type { LatLng, Place, PlaceView } from '../types';
import { locale, t } from './i18n.ts';

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  if (m < 100000) return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
  return `${Math.round(m / 1000).toLocaleString(locale)} km`;
}

/** Ortalama yürüme hızı ~4.8 km/sa */
export function walkMinutes(m: number): number {
  return Math.max(1, Math.round(m / 80));
}

/** Yürüme süresi yalnızca yürünebilir mesafede (2 km'ye kadar) gösterilir; ötesinde null */
export const WALK_LABEL_MAX_M = 2000;

export function formatWalk(m: number): string | null {
  if (m > WALK_LABEL_MAX_M) return null;
  return t('{v0} dk yürüme', { v0: walkMinutes(m) });
}

/** "350 m · 4 dk yürüme" ya da (2 km üstünde) yalnızca "26,4 km" */
export function formatDistanceWalk(m: number): string {
  const walk = formatWalk(m);
  return walk ? `${formatDistance(m)} · ${walk}` : formatDistance(m);
}

export function formatScore(n: number): string {
  return n.toFixed(1).replace('.', ',');
}

export function toView(p: Place, user: LatLng | null): PlaceView {
  return { ...p, distance: user ? distanceMeters(user, p) : null };
}

/**
 * ACİL: 2 km içindeki ÜCRETSİZ mekanlar arasından yakınlık (%70) + puan (%30) skoruyla seçer;
 * oylanmamış mekan puanda nötr sayılır. 2 km içinde ücretsiz yoksa en yakın mekanı döner.
 */
export function pickEmergency(places: PlaceView[], radiusM = 2000, { preferAccessible = false } = {}): PlaceView | null {
  // Son 3 saatte kapalı bildirilen mekanlar atlanır
  const known = places.filter((p) => p.distance !== null && !p.status.closed).sort((a, b) => a.distance! - b.distance!);
  // Ayar: engelli erişimli tercih — yarıçap içinde varsa önce ücretsiz olanı, yoksa en yakınını seç
  if (preferAccessible) {
    const acc = known.filter((p) => p.accessible && p.distance! <= radiusM);
    const pick = acc.find((p) => !p.stats.isPaid) ?? acc[0];
    if (pick) return pick;
  }
  const free = known.filter((p) => !p.stats.isPaid && p.distance! <= radiusM);
  if (free.length === 0) return known[0] ?? null;
  const maxD = Math.max(...free.map((p) => p.distance!), 1);
  const score = (p: PlaceView) => 0.7 * (1 - p.distance! / maxD) + 0.3 * (p.stats.voteCount ? (p.stats.rating - 1) / 4 : 0.5);
  return free.reduce((best, p) => (score(p) > score(best) ? p : best));
}

/** Dış harita uygulamasında yürüyüş yol tarifi (Android'de Google Haritalar uygulaması açılır) */
export function externalMapsUrl(p: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lng.toFixed(6)}&travelmode=walking`;
}

export interface EmergencyReason {
  /** Kartta gösterilen gerekçe, ör. "En yakın ücretsiz · 110 m'deki ücretli atlandı" */
  text: string;
  /** Seçilenden daha yakın ama ücretsiz olmadığı için atlanan yer */
  skipped: PlaceView | null;
}

/** ACİL seçiminin gerekçesi (pickEmergency ile aynı kurallar: kapalı bildirilenler sayılmaz) */
export function emergencyReason(places: PlaceView[], target: PlaceView, radiusM = 2000, { preferAccessible = false } = {}): EmergencyReason {
  if (preferAccessible && target.accessible) return { text: t('Engelli erişimli en yakın tuvalet (ayarlarınıza göre)'), skipped: null };
  const known = places.filter((p) => p.distance !== null && !p.status.closed).sort((a, b) => a.distance! - b.distance!);
  const nearest = known[0];
  const td = target.distance ?? 0;
  if (target.stats.isPaid) {
    const freeNear = known.some((p) => !p.stats.isPaid && p.distance! <= radiusM);
    const kind = target.stats.fee === 'customers' ? t('müşterilere açık') : t('ücretli');
    return { text: freeNear ? t('Daha yakın ama {kind}', { kind }) : t('{v0} içinde ücretsiz tuvalet yok · en yakın yer seçildi', { v0: formatDistance(radiusM) }), skipped: null };
  }
  const nearestFree = known.find((p) => !p.stats.isPaid);
  const base = nearestFree && nearestFree.id !== target.id ? t('Yakın ve iyi puanlı ücretsiz tuvalet') : t('En yakın ücretsiz tuvalet');
  if (nearest && nearest.id !== target.id && nearest.stats.isPaid && nearest.distance! < td) {
    const kind = nearest.stats.fee === 'customers' ? t('müşterilere açık yer') : t('ücretli yer');
    return { text: t('{base} · {v1} uzaktaki {kind} atlandı', { base, v1: formatDistance(nearest.distance!), kind }), skipped: nearest };
  }
  return { text: base, skipped: null };
}
