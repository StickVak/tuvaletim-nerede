import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, useMap, useMapEvents } from 'react-leaflet';
import type { LatLng, PlaceView } from '../types';
import { toiletIcon, userIcon } from '../lib/mapIcons';
import { CATEGORIES } from '../lib/categories';
import { buildClusterIndex, clusterBadge, CLUSTER_MAX_ZOOM, CLUSTER_MIN_ZOOM, visibleItems } from '../lib/clusters';
import BaseTiles from './BaseTiles';
import { reducedMotion } from '../lib/motion';
import { t } from '../lib/i18n';

/** İşaretçinin iç öğesine tek seferlik animasyon sınıfı (Leaflet dış öğenin transform'unu kullanır) */
function animateMarker(m: L.Marker, cls: string, delayMs = 0) {
  const el = m.getElement()?.firstElementChild as HTMLElement | null;
  if (!el || reducedMotion()) return;
  el.style.animationDelay = `${delayMs}ms`;
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}
const MAX_DROPS = 40; // ilk düşüşte canlandırılan en fazla işaretçi (gerisi doğrudan görünür)

export interface FlyCommand {
  key: number;
  center?: LatLng;
  zoom?: number;
  bounds?: LatLng[];
  /** Hedefi ekranda kaydırmak için piksel ofseti (panellerin kapattığı alanı telafi eder) */
  offset?: [number, number];
  padding?: { top: number; right: number; bottom: number; left: number };
}

function Controller({ fly, onReady }: { fly: FlyCommand | null; onReady?: (map: L.Map) => void }) {
  const map = useMap();

  useEffect(() => {
    onReady?.(map);
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map, onReady]);

  useEffect(() => {
    if (!fly) return;
    if (fly.bounds && fly.bounds.length > 1) {
      const pad = fly.padding ?? { top: 60, right: 72, bottom: 60, left: 48 };
      map.flyToBounds(L.latLngBounds(fly.bounds.map((p) => [p.lat, p.lng])), {
        paddingTopLeft: [pad.left, pad.top],
        paddingBottomRight: [pad.right, pad.bottom],
        maxZoom: 17,
        duration: 0.9,
      });
      return;
    }
    if (fly.center) {
      const zoom = fly.zoom ?? Math.max(map.getZoom(), 16);
      let target = L.latLng(fly.center.lat, fly.center.lng);
      if (fly.offset) {
        // Hedefin görünür alanın ortasında kalması için harita merkezini ters yönde kaydır
        const pt = map.project(target, zoom).subtract(fly.offset);
        target = map.unproject(pt, zoom);
      }
      map.flyTo(target, zoom, { duration: 0.8 });
    }
  }, [fly, map]);

  return null;
}

/**
 * Pinleri uzaklaştırınca kümeleyen katman (sakin, sayıya göre boyutlanan baloncuklar). Kümeleme Supercluster indeksiyle yapılır ve
 * haritaya yalnızca görünen alandaki kümeler/pinler eklenir (48 bin pinin hepsi için işaretçi oluşturulmaz).
 */
function ClusterLayer({ places, onRouteIds, picking, onSelect, onPick }: { places: PlaceView[]; onRouteIds: Set<string>; picking: boolean; onSelect: (id: string) => void; onPick: (p: LatLng) => void }) {
  const map = useMap();
  // Tıklama işleyicileri her render'da değişir; pinleri yeniden kurmamak için ref ile okunur
  const handlers = useRef({ picking, onSelect, onPick });
  handlers.current = { picking, onSelect, onPick };

  // Yalnızca pinin görünümünü etkileyen alanlar değişince yeniden kur (konum güncellemesinde değil)
  const signature = useMemo(
    () => places.map((p) => `${p.id}|${p.category}|${p.stats.isPaid}|${p.status.closed}|${onRouteIds.has(p.id)}`).join(','),
    [places, onRouteIds],
  );
  const placesRef = useRef(places);
  placesRef.current = places;
  const onRouteIdsRef = useRef(onRouteIds);
  onRouteIdsRef.current = onRouteIds;

  useEffect(() => {
    const list = placesRef.current;
    const routeIds = onRouteIdsRef.current;
    const index = buildClusterIndex(list);
    const layer = L.layerGroup().addTo(map);
    // Görünümde kalan işaretçiler kaydırmada yeniden oluşturulmaz
    let shown = new Map<string, L.Marker>();

    const pointMarker = (p: PlaceView) => {
      const m = L.marker([p.lat, p.lng], {
        icon: toiletIcon(p.category, p.stats.isPaid ? 'paid' : 'free', 'normal', p.status.closed, routeIds.has(p.id)),
        title: p.name,
      });
      // Ekran okuyucu: işaretçinin adı ve türü (Leaflet divIcon'a yalnızca title verir)
      m.on('add', () => m.getElement()?.setAttribute('aria-label', `${p.name}, ${CATEGORIES[p.category].label}`));
      m.on('click', (e: L.LeafletMouseEvent) =>
        handlers.current.picking ? handlers.current.onPick({ lat: e.latlng.lat, lng: e.latlng.lng }) : handlers.current.onSelect(p.id),
      );
      return m;
    };
    const clusterMarker = (id: number, count: number, lat: number, lng: number) => {
      const b = clusterBadge(count);
      const m = L.marker([lat, lng], {
        icon: L.divIcon({ html: `<div class="tn-cluster t${b.tier}" style="width:${b.size}px;height:${b.size}px"><span>${b.label}</span></div>`, className: '', iconSize: [b.size, b.size] }),
        title: `${count} mekan`,
        keyboard: true,
      });
      m.on('add', () => m.getElement()?.setAttribute('aria-label', t('{count} mekanlık küme, yakınlaştırmak için seçin', { count })));
      // Tıklanınca kümenin ayrıldığı seviyeye yakınlaş
      m.on('click', () => map.flyTo([lat, lng], Math.min(index.getClusterExpansionZoom(id), CLUSTER_MAX_ZOOM + 1), { duration: 0.5 }));
      return m;
    };

    // İlk çizim (açılış ya da filtre değişimi): ekrandakiler merkezden dışa doğru sırayla düşer.
    // Sonraki çizimler (kaydırma / yakınlaştırma): yalnızca yeni beliren kümeler/pinler büyüyerek gelir.
    let first = true;
    const render = () => {
      const b = map.getBounds().pad(0.3);
      const items = visibleItems(index, list, [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], map.getZoom());
      const next = new Map<string, L.Marker>();
      const added: L.Marker[] = [];
      for (const it of items) {
        const key = it.kind === 'cluster' ? `c${it.id}` : `p${it.place.id}`;
        const m = shown.get(key) ?? (it.kind === 'cluster' ? clusterMarker(it.id, it.count, it.lat, it.lng) : pointMarker(it.place));
        next.set(key, m);
        if (!shown.has(key)) {
          layer.addLayer(m);
          added.push(m);
        }
      }
      for (const [key, m] of shown) if (!next.has(key)) layer.removeLayer(m);
      shown = next;
      const view = map.getBounds();
      const center = map.getCenter();
      const inView = added.filter((m) => view.contains(m.getLatLng()));
      if (first) {
        inView
          .sort((a, b2) => center.distanceTo(a.getLatLng()) - center.distanceTo(b2.getLatLng()))
          .slice(0, MAX_DROPS)
          .forEach((m, i) => animateMarker(m, 'tn-drop', Math.min(i * 22, 450)));
      } else if (inView.length <= 60) {
        inView.forEach((m) => animateMarker(m, 'tn-appear'));
      }
      first = false;
    };
    render();
    map.on('moveend', render);
    return () => {
      map.off('moveend', render);
      map.removeLayer(layer);
    };
  }, [signature, map]);

  return null;
}

/**
 * Yürüme rotası: gerçek rota harita uçuşu bitince başlangıçtan hedefe doğru çizilerek uzar (stroke-dashoffset);
 * kuş uçuşu (yaklaşık) kesikli çizgi yalnızca solarak gelir. Yeni rota gelince yeniden çizilir.
 */
function RouteLine({ points, approximate }: { points: [number, number][]; approximate: boolean }) {
  const map = useMap();
  const signature = points.map((p) => p.join(',')).join(';');
  useEffect(() => {
    const lines = approximate
      ? [L.polyline(points, { color: '#2563EB', weight: 4, opacity: 0.9, dashArray: '6 10', lineCap: 'round', className: 'tn-route-fade' })]
      : [
          L.polyline(points, { color: '#FFFFFF', weight: 10, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }),
          L.polyline(points, { color: '#2563EB', weight: 6, opacity: 1, lineCap: 'round', lineJoin: 'round' }),
        ];
    for (const l of lines) l.addTo(map);
    if (approximate || reducedMotion()) return () => lines.forEach((l) => l.remove());

    const paths = lines.map((l) => l.getElement() as SVGPathElement | undefined).filter((p): p is SVGPathElement => Boolean(p));
    paths.forEach((p) => (p.style.opacity = '0'));
    let done = false;
    const draw = () => {
      if (done) return;
      done = true;
      for (const p of paths) {
        const len = p.getTotalLength();
        p.style.strokeDasharray = `${len}`;
        p.style.strokeDashoffset = `${len}`;
        p.style.opacity = '';
        p.getBoundingClientRect(); // başlangıç durumunu uygula
        p.style.transition = 'stroke-dashoffset 0.9s cubic-bezier(0.4, 0, 0.2, 1)';
        p.style.strokeDashoffset = '0';
        // Bitince çizgi düz hale döner (sonraki yakınlaştırmalarda uzunluk değişse de tam görünür)
        p.addEventListener('transitionend', () => {
          p.style.strokeDasharray = '';
          p.style.strokeDashoffset = '';
          p.style.transition = '';
        }, { once: true });
      }
    };
    // Harita rotaya uçarken çizim yapılırsa uzunluk yakınlaşmayla bozulur: uçuş bitince başla
    map.once('moveend', draw);
    const fallback = window.setTimeout(draw, 1300);
    return () => {
      done = true;
      window.clearTimeout(fallback);
      map.off('moveend', draw);
      lines.forEach((l) => l.remove());
    };
  }, [signature, approximate, map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Haritaya zıplayarak gelen işaretçi (seçilen pin, rota hedefi) */
function PoppingMarker(props: React.ComponentProps<typeof Marker>) {
  const ref = useRef<L.Marker>(null);
  useEffect(() => {
    if (ref.current) animateMarker(ref.current, 'tn-pop');
  }, []);
  return <Marker ref={ref} {...props} />;
}

function ClickHandler({ onClick }: { onClick: (p: LatLng) => void }) {
  useMapEvents({
    click(e) {
      onClick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

interface Props {
  initialCenter: LatLng;
  initialZoom: number;
  /** Haritanın kaydırılabileceği alan: [[güney, batı], [kuzey, doğu]] */
  maxBounds?: [[number, number], [number, number]];
  places: PlaceView[];
  user: LatLng | null;
  selectedId: string | null;
  /** Rota hedefi; Acil modunda kırmızı, yol tarifinde seçili pin */
  routeTargetId: string | null;
  routeMode: 'emergency' | 'navigate' | null;
  route: LatLng[] | null;
  /** true: kuş uçuşu (kesikli) çizgi */
  routeApproximate: boolean;
  /** Rota çizgisine 150 m yakın tuvaletler */
  onRouteIds: Set<string>;
  picking: boolean;
  pickedLocation: LatLng | null;
  fly: FlyCommand | null;
  onSelect: (id: string) => void;
  onMapClick: (p: LatLng) => void;
  onReady?: (map: L.Map) => void;
}

export default function MapView({
  initialCenter,
  initialZoom,
  maxBounds,
  places,
  user,
  selectedId,
  routeTargetId,
  routeMode,
  route,
  routeApproximate,
  onRouteIds,
  picking,
  pickedLocation,
  fly,
  onSelect,
  onMapClick,
  onReady,
}: Props) {
  // Seçili, rota hedefi ve rota üzerindekiler kümeye girmez: rozetleriyle her zaman görünür
  const isHighlighted = (id: string) => id === selectedId || id === routeTargetId || onRouteIds.has(id);
  const clustered = useMemo(() => places.filter((p) => !isHighlighted(p.id)), [places, selectedId, routeTargetId, onRouteIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const highlighted = useMemo(() => places.filter((p) => isHighlighted(p.id)), [places, selectedId, routeTargetId, onRouteIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const routeLatLngs = useMemo(
    () => (route ? route.map((p) => [p.lat, p.lng] as [number, number]) : null),
    [route],
  );

  return (
    <div className={`absolute inset-0 z-0 ${picking ? 'picking' : ''} ${route ? 'routing' : ''}`}>
      <MapContainer
        center={[initialCenter.lat, initialCenter.lng]}
        zoom={initialZoom}
        minZoom={CLUSTER_MIN_ZOOM}
        maxBounds={maxBounds}
        maxBoundsViscosity={0.8}
        zoomControl={false}
        attributionControl
        className="h-full w-full"
      >
        <BaseTiles />
        <Controller fly={fly} onReady={onReady} />
        <ClickHandler onClick={onMapClick} />

        {/* Rota servisi yanıt vermezse kesikli kuş uçuşu çizgi; gerçek rota çizilerek uzar */}
        {routeLatLngs && <RouteLine points={routeLatLngs} approximate={routeApproximate} />}

        <ClusterLayer places={clustered} onRouteIds={onRouteIds} picking={picking} onSelect={onSelect} onPick={onMapClick} />

        {/* Seçili pin ve rota hedefi kümeye girmez: her zaman görünür */}
        {highlighted.map((t) => (
          <PoppingMarker
            key={t.id}
            position={[t.lat, t.lng]}
            icon={toiletIcon(
              t.category,
              t.stats.isPaid ? 'paid' : 'free',
              t.id === routeTargetId ? (routeMode === 'emergency' ? 'emergency' : 'selected') : t.id === selectedId ? 'selected' : 'normal',
              t.status.closed,
              onRouteIds.has(t.id),
            )}
            title={t.name}
            zIndexOffset={t.id === routeTargetId ? 1000 : t.id === selectedId ? 500 : 300}
            eventHandlers={{
              click: (e) => {
                if (picking) onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
                else onSelect(t.id);
              },
            }}
          />
        ))}

        {pickedLocation && (
          <Marker position={[pickedLocation.lat, pickedLocation.lng]} icon={toiletIcon('diger', 'paid', 'new')} zIndexOffset={2000} />
        )}

        {user && <Marker position={[user.lat, user.lng]} icon={userIcon} zIndexOffset={1500} interactive={false} />}
      </MapContainer>
    </div>
  );
}
