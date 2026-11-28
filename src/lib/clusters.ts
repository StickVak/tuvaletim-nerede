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
 * radius 48 px (256 px'lik karo ölçüsünde) eski maxClusterRadius ile aynı.
 */
export function buildClusterIndex(places: LatLng[]): ClusterIndex {
  return new Supercluster<{ i: number }>({ radius: 48, extent: 256, minZoom: CLUSTER_MIN_ZOOM, maxZoom: CLUSTER_MAX_ZOOM, minPoints: 2 }).load(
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
