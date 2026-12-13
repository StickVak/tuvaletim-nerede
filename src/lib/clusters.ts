import Supercluster from 'supercluster';
import type { LatLng } from '../types';

/** Bu yakınlaştırmanın üstünde küme yok, pinler tek tek (eski disableClusteringAtZoom: 17) */
export const CLUSTER_MAX_ZOOM = 16;
/** Harita bundan fazla uzaklaşmaz (MapView minZoom); daha alt seviyeler indekslenmez */
export const CLUSTER_MIN_ZOOM = 5;

export type ClusterIndex = Supercluster<{ i: number }>;
export type VisibleItem<T> =
  | { kind: 'cluster'; id: number; count: number; lat: number; lng: number }
  | { kind: 'point'; place: T };

/**
 * KD-ağacı tabanlı kümeleme indeksi (Supercluster). 48 bin noktayı telefonda bile bir saniyenin altında indeksler;
 * leaflet.markercluster her pini her seviyede tek tek yerleştirdiği için aynı iş saniyeler sürüyordu.
 * radius 80 px (256 px'lik karo ölçüsünde): ekranda daha az, daha seyrek küme (göz yormasın).
 */
export function buildClusterIndex(places: LatLng[]): ClusterIndex {
  return new Supercluster<{ i: number }>({ radius: 80, extent: 256, minZoom: CLUSTER_MIN_ZOOM, maxZoom: CLUSTER_MAX_ZOOM, minPoints: 2 }).load(
    places.map((p, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { i } })),
  );
}

/** Görünen alandaki kümeler ve tek pinler. bbox: [batı, güney, doğu, kuzey] */
export function visibleItems<T>(index: ClusterIndex, places: T[], bbox: [number, number, number, number], zoom: number): VisibleItem<T>[] {
  return index.getClusters(bbox, Math.round(zoom)).map((f) => {
    const [lng, lat] = f.geometry.coordinates;
    const p = f.properties;
    return 'cluster' in p && p.cluster
      ? { kind: 'cluster', id: p.cluster_id, count: p.point_count, lat, lng }
      : { kind: 'point', place: places[(p as { i: number }).i] };
  });
}

/**
 * Küme baloncuğunun boyutu ve etiketi: küçük kümeler küçük ve sakin, büyükler biraz daha belirgin.
 * Binler kısaltılır (1.250 → "1,3B", 12.400 → "12B") ki baloncuk genişlemesin.
 */
export function clusterBadge(count: number): { size: number; label: string; tier: 1 | 2 | 3 | 4 } {
  const tier = count < 10 ? 1 : count < 100 ? 2 : count < 1000 ? 3 : 4;
  const size = [0, 26, 30, 34, 38][tier];
  const label = count < 1000 ? String(count) : count < 10_000 ? `${(Math.round(count / 100) / 10).toString().replace('.', ',')}B` : `${Math.round(count / 1000)}B`;
  return { size, label, tier };
}
