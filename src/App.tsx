import { useCallback, useEffect, useMemo, useRef, useState, Fragment } from 'react';
import type L from 'leaflet';
import { Check, Crosshair, MapPin, Settings as SettingsIcon, Siren, X } from 'lucide-react';
import type { Filters, LatLng, Place, PlaceDraft, PlaceView, ReportType, RouteState, ToastMessage } from './types';
import { api } from './api';
import { usePlaces } from './hooks/usePlaces';
import { useAuth } from './hooks/useAuth';
import { distanceMeters, emergencyReason, pickEmergency, toView } from './lib/geo';
import { TURKEY_BOUNDS, TURKEY_CENTER, TURKEY_ZOOM, findProvince, matchesLocation } from './lib/turkey';
import { applyFilters, matchesCategory, matchesSearch, normalizeSearch, searchTerms, SORT_LABELS, sortPlaces } from './lib/filters';
import { CATEGORIES } from './lib/categories';
import { placesOnRoute } from './lib/corridor';
import { fetchWalkingRoute, WALK_SPEED_MPS } from './lib/route';
import { STORAGE_ERROR_EVENT, usePersistentState } from './hooks/usePersistentState';
import { useGeolocation } from './hooks/useGeolocation';
import { useElementHeight } from './hooks/useElementHeight';
import { useMediaQuery } from './hooks/useMediaQuery';
import { useTheme } from './hooks/useTheme';
import MapView, { type FlyCommand } from './components/MapView';
import BottomSheet, { PEEK_HEIGHT, snapHeights, type SheetSnap } from './components/BottomSheet';
import FloatingControls from './components/FloatingControls';
import ToiletListItem from './components/ToiletListItem';
import PlaceDetail from './components/PlaceDetail';
import EmergencyCard from './components/EmergencyCard';
import RouteCard from './components/RouteCard';
import ArrivalModal from './components/ArrivalModal';
import AddIntro from './components/AddIntro';
import PlayBadge from './components/PlayBadge';
import { showPlayBadge } from './lib/play';
import SettingsDrawer from './components/SettingsDrawer';
import AddToiletModal from './components/AddToiletModal';
import Sidebar from './components/Sidebar';
import ShowMore, { useListLimit } from './components/ShowMore';
import SearchBox from './components/SearchBox';
import Toasts from './components/Toasts';
import InstallBanner from './components/InstallBanner';
import { readAuthReturn, stripAuthParams } from './lib/authReturn';
import LocationBanner from './components/LocationBanner';
import LocationPrime from './components/LocationPrime';
import Celebration, { type CelebrationData } from './components/Celebration';
import { EmptyResults, NoLocationHint, ListSkeleton, LoadError } from './components/ListStates';
import { useOnline } from './hooks/useOnline';
import { haptic, morphTransition } from './lib/motion';
import { initAds, recordEvaluation, showAdIfDue } from './lib/ads';
import { listenForAppAuth } from './lib/nativeAuth';
import AuthModal from './components/AuthModal';
import AccountButton from './components/AccountButton';
import ProfileModal from './components/ProfileModal';
import UserProfileModal from './components/UserProfileModal';
import { locale, t } from './lib/i18n';
import AdSlot from './components/AdSlot';
import { AD_SLOTS, listAdAfter, loadFundingChoices } from './lib/webAds';

const DEFAULT_FILTERS: Filters = { sort: 'distance', chips: [], category: '', province: '', district: '' };
/** Masaüstü: kenar panel (16 + 400 + 16) */
const SIDEBAR_SPACE = 432;
const DETAIL_WIDTH = 400;

export default function App() {
  const rootRef = useRef<HTMLDivElement>(null);
  const rootHeight = useElementHeight(rootRef);
  const desktop = useMediaQuery('(min-width: 1024px)');
  const mapRef = useRef<L.Map | null>(null);
  const onMapReady = useCallback((m: L.Map) => {
    mapRef.current = m;
  }, []);

  // ---------- Veriler (Express API) ----------
  const auth = useAuth();
  const [theme, setTheme] = useTheme();
  const { places, error: placesError, staleAt, replace: replacePlace, refresh: refreshPlaces } = usePlaces(auth.user?.id ?? null);
  // Çevrimdışı / sunucuya ulaşılamadı: son kaydedilen liste gösteriliyor
  const staleLabel = staleAt ? t('Çevrimdışı · son güncelleme {v0}', { v0: new Date(staleAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : null;
  const loading = places === undefined;

  // ---------- Kalıcı tercihler ----------
  const [filters, setFilters] = usePersistentState<Filters>('tn.filters.v2', DEFAULT_FILTERS);

  // ---------- UI durumu ----------
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>('peek');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [viewUserId, setViewUserId] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [draftLocation, setDraftLocation] = useState<LatLng | null>(null);
  const [route, setRoute] = useState<RouteState | null>(null);
  const [fly, setFly] = useState<FlyCommand | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const routeReq = useRef(0);

  const toast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    if (tone === 'error') haptic('warning');
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  // Başarı kutlaması (puan, varış değerlendirmesi, mekan önerisi)
  const [celebration, setCelebration] = useState<CelebrationData | null>(null);
  const celebrating = useRef(false);
  const celebrate = useCallback((c: Omit<CelebrationData, 'id'>) => {
    haptic('success');
    celebrating.current = true;
    setCelebration({ ...c, id: Date.now() });
  }, []);
  // Android uygulamasında: her 3 değerlendirmede bir, kutlama kapanınca kapatılabilir tam ekran reklam (lib/ads.ts)
  const endCelebration = useCallback(() => {
    celebrating.current = false;
    setCelebration(null);
    void showAdIfDue();
  }, []);
  useEffect(() => {
    void initAds();
    return listenForAppAuth();
  }, []);
  /** Puan verildi / güncellendi: sayılır; kutlama açılmadıysa (güncelleme) reklam bildirimden sonra gelir */
  const onVoted = useCallback(
    (p: Place) => {
      replacePlace(p);
      recordEvaluation();
      window.setTimeout(() => {
        if (!celebrating.current) void showAdIfDue();
      }, 1600);
    },
    [replacePlace],
  );

  // Bağlantı: koptuğunda bildir, geri gelince listeyi tazele
  const online = useOnline();
  const wasOffline = useRef(false);
  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      toast(t('İnternet bağlantısı yok. Son kaydedilen liste ve harita gösteriliyor.'), 'error');
    } else if (wasOffline.current) {
      wasOffline.current = false;
      toast(t('Bağlantı geri geldi.'), 'success');
      void refreshPlaces();
    }
  }, [online, toast, refreshPlaces]);

  // Google ile girişten dönüş (?auth=google / ?auth_error=…): bildirim göster, adres çubuğunu temizle.
  // Oturumun kendisi AuthProvider'ın açılıştaki sessiz tazelemesiyle (güvenilir cihaz çerezi) açılır.
  const authReturnShown = useRef(false);
  useEffect(() => {
    if (authReturnShown.current) return;
    authReturnShown.current = true;
    const r = readAuthReturn(window.location.search);
    if (!r) return;
    toast(r.text, r.tone);
    window.history.replaceState(null, '', stripAuthParams(window.location.href));
  }, [toast]);

  useEffect(() => {
    const onErr = () => toast(t('Tarayıcı depolama alanı dolu.'), 'error');
    window.addEventListener(STORAGE_ERROR_EVENT, onErr);
    return () => window.removeEventListener(STORAGE_ERROR_EVENT, onErr);
  }, [toast]);

  // ---------- Konum ----------
  const gps = useGeolocation();
  // GPS yoksa kullanıcının haritada elle işaretlediği konum (yalnızca bu oturum)
  const [manualLocation, setManualLocation] = useState<LatLng | null>(null);
  const [remarking, setRemarking] = useState(false);
  const [locationDeclined, setLocationDeclined] = useState(false);
  const located = gps.position ?? manualLocation;
  const userLat = located?.lat;
  const userLng = located?.lng;
  const user = useMemo<LatLng | null>(() => (userLat != null && userLng != null ? { lat: userLat, lng: userLng } : null), [userLat, userLng]);

  const gpsUnavailable = !gps.position && (gps.status === 'denied' || gps.status === 'unsupported');
  const markingLocation = remarking || (gpsUnavailable && !manualLocation);

  // İlk GPS konumu gelince haritayı ona odakla
  const focusedRef = useRef(false);
  useEffect(() => {
    if (!gps.position || focusedRef.current) return;
    focusedRef.current = true;
    setFly({ key: Date.now(), center: gps.position, zoom: 16, offset: desktop ? [SIDEBAR_SPACE / 2, 0] : [0, -PEEK_HEIGHT / 2] });
  }, [gps.position, desktop]);

  useEffect(() => {
    // Çevrimdışıyken bağlantı bildirimi zaten gösterildi: ikinci kırmızı bildirim yok
    if (placesError && online) toast(placesError, 'error');
  }, [placesError, online, toast]);

  // İl / ilçe filtresi seçilince haritayı oraya götür: eşleşen mekanların sınırına, yoksa il merkezine
  const locationFilterKey = `${filters.province ?? ''}|${filters.district ?? ''}`;
  const lastLocationFilter = useRef(locationFilterKey);
  useEffect(() => {
    if (lastLocationFilter.current === locationFilterKey || !places) return;
    lastLocationFilter.current = locationFilterKey;
    if (!filters.province) return;
    const pts = places.filter((p) => matchesLocation(p, filters.province, filters.district));
    const il = findProvince(filters.province);
    const padding = desktop ? { top: 70, right: 90, bottom: 70, left: SIDEBAR_SPACE + 40 } : { top: 120, right: 48, bottom: PEEK_HEIGHT + 40, left: 48 };
    if (pts.length > 1) setFly({ key: Date.now(), bounds: pts, padding });
    else if (pts.length === 1) setFly({ key: Date.now(), center: pts[0], zoom: 15 });
    else if (il) setFly({ key: Date.now(), center: il, zoom: filters.district ? 11 : 9 });
  }, [locationFilterKey, places]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Görünüm modeli ----------
  const views: PlaceView[] = useMemo(() => (places ?? []).map((p) => toView(p, user)), [places, user]);

  // Aktif rotaya 150 m yakın diğer tuvaletler ("Yolunuzun üstünde")
  const [routeOnly, setRouteOnly] = useState(false);
  const onRouteIds = useMemo(
    () => (route && !route.loading ? placesOnRoute(views, route.points, route.placeId) : new Set<string>()),
    [views, route],
  );
  const routeFilter = (items: PlaceView[]) =>
    route && routeOnly ? items.filter((p) => onRouteIds.has(p.id) || p.id === route.placeId) : items;

  // Arama metinleri on binlerce mekan için bir kez normalleştirilir (her tuş vuruşunda değil); ilk aramaya kadar hesaplanmaz
  const searching = query.trim() !== '';
  const searchKeys = useMemo(
    () =>
      searching
        ? new Map((places ?? []).map((t) => [t.id, normalizeSearch([t.name, CATEGORIES[t.category]?.label, t.district, t.province, t.address].filter(Boolean).join(' '))]))
        : null,
    [places, searching],
  );

  const listed = useMemo(() => {
    const terms = searchTerms(query);
    let items = routeFilter(applyFilters(views, filters.chips)).filter(
      (t) => matchesCategory(t, filters.category) && matchesLocation(t, filters.province, filters.district),
    );
    // Arama tür adını da kapsar ("cami", "restoran")
    // Kelimeler ayrı ayrı (VE) eşleşir: "kordon konak", "tuvalet kordon"
    if (terms.length && searchKeys) items = items.filter((t) => matchesSearch(searchKeys.get(t.id), terms));
    return sortPlaces(items, filters.sort);
  }, [views, filters, query, searchKeys, route, routeOnly, onRouteIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const sheetList = useListLimit(listed, `${query}|${JSON.stringify(filters)}`);

  const markers = useMemo(() => {
    const base = routeFilter(applyFilters(views, filters.chips)).filter(
      (t) => matchesCategory(t, filters.category) && matchesLocation(t, filters.province, filters.district),
    );
    const ensure = [route?.placeId, selectedId].filter(Boolean) as string[];
    const missing = ensure.filter((id) => !base.some((t) => t.id === id));
    return missing.length ? [...base, ...views.filter((t) => missing.includes(t.id))] : base;
  }, [views, filters.chips, filters.category, filters.province, filters.district, route, selectedId, routeOnly, onRouteIds]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = selectedId ? views.find((t) => t.id === selectedId) ?? null : null;
  const routePlace = route ? views.find((t) => t.id === route.placeId) ?? null : null;

  // Varış ve değerlendirme: GPS hedefe 20 m girince (rota başına bir kez) ya da Rotayı Bitir
  const [arrivalId, setArrivalId] = useState<string | null>(null);
  const arrivedFor = useRef(0);
  useEffect(() => {
    if (!route || route.loading || !gps.position || !routePlace || arrivedFor.current === routeReq.current) return;
    if (distanceMeters(gps.position, routePlace) <= 20) {
      arrivedFor.current = routeReq.current;
      setArrivalId(route.placeId);
    }
  }, [route, routePlace, gps.position]);
  const arrivalPlace = arrivalId ? views.find((t) => t.id === arrivalId) ?? null : null;
  const H = rootHeight || window.innerHeight;
  const heights = snapHeights(H);

  // ---------- Eylemler ----------
  /** photo: listeden seçimde kartın fotoğrafı — mobilde ayrıntı sayfasının fotoğrafına dönüşerek açılır */
  const selectPlace = useCallback(
    (id: string, photo?: HTMLElement | null) => {
      const t = views.find((x) => x.id === id);
      if (!t) return;
      haptic('select');
      const open = () => {
        setSelectedId(id);
        if (!desktop) setSheetSnap('peek');
        setFly({
          key: Date.now(),
          center: t,
          zoom: 17,
          offset: desktop ? [(SIDEBAR_SPACE + DETAIL_WIDTH + 16) / 2, 0] : [0, -H * 0.38],
        });
      };
      if (!desktop && photo) morphTransition(open, photo);
      else open();
    },
    [views, desktop, H],
  );

  const closeDetail = () => setSelectedId(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (addOpen && !picking) setAddOpen(false);
      else if (settingsOpen) setSettingsOpen(false);
      else setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [addOpen, picking, settingsOpen]);

  const locateMe = () => {
    if (!gps.position) {
      // GPS yok: izni yeniden dene ve konumu haritada yeniden işaretlet
      gps.retry();
      if (manualLocation) setRemarking(true);
    }
    if (!user) return;
    setFly({
      key: Date.now(),
      center: user,
      zoom: 16,
      offset: desktop ? [SIDEBAR_SPACE / 2, 0] : [0, -(heights[sheetSnap === 'full' ? 'half' : sheetSnap] / 2) + 30],
    });
  };

  const zoom = (d: 1 | -1) => (d > 0 ? mapRef.current?.zoomIn() : mapRef.current?.zoomOut());

  /** Konum yok ya da hâlâ bekleniyor: elle işaretleme modunu aç */
  const promptLocation = () => {
    setRemarking(true);
    toast(t('Önce haritada konumunuzu işaretleyin.'), 'error');
  };

  /** Kullanıcının konumundan hedefe uygulama içi yaya rotası (OSRM; yanıt yoksa kuş uçuşu) */
  const startRoute = async (target: PlaceView, mode: RouteState['mode']) => {
    if (!user) return promptLocation();
    const req = Date.now();
    routeReq.current = req;
    setRouteOnly(false);
    setSelectedId(null);
    setSheetSnap('peek');
    const straight = target.distance ?? 0;
    setRoute({ placeId: target.id, mode, points: [user, target], approximate: true, distance: straight, duration: Math.round(straight / WALK_SPEED_MPS), loading: true });
    const padding = desktop
      ? { top: 70, right: 90, bottom: 70, left: SIDEBAR_SPACE + 460 }
      : { top: mode === 'emergency' ? 290 : 200, right: 72, bottom: PEEK_HEIGHT + 50, left: 48 };
    setFly({ key: req, bounds: [user, target], padding });

    const r = await fetchWalkingRoute(user, target);
    if (routeReq.current !== req) return;
    setRoute((cur) => (cur ? { ...cur, ...r, loading: false } : cur));
    if (!r.approximate) setFly({ key: Date.now(), bounds: r.points, padding });
  };

  const startEmergency = () => {
    haptic('heavy');
    if (!user) return promptLocation();
    const target = pickEmergency(views, 2000, { preferAccessible });
    if (!target) {
      toast(t('Kayıtlı tuvalet bulunamadı.'), 'error');
      return;
    }
    void startRoute(target, 'emergency');
  };

  const navigateTo = (id: string) => {
    const target = views.find((p) => p.id === id);
    if (target) void startRoute(target, 'navigate');
  };

  /** Favori: iyimser güncelleme, hata olursa geri alınır */
  const toggleFavorite = async (p: Place) => {
    if (!auth.requireAuth()) return;
    haptic('tap');
    replacePlace({ ...p, isFavorite: !p.isFavorite });
    try {
      await api(`/favorites/${p.id}`, { method: p.isFavorite ? 'DELETE' : 'PUT' });
    } catch (e) {
      replacePlace(p);
      toast((e as Error).message, 'error');
    }
  };

  const reportStatus = async (id: string, type: ReportType) => {
    if (!auth.requireAuth()) return;
    try {
      const updated = await api<Place>(`/places/${id}/reports`, { method: 'POST', body: { type } });
      replacePlace(updated);
      haptic('success');
      toast(
        type === 'closed' && updated.status.closed
          ? t('Teşekkürler! Mekan geçici olarak kapalı işaretlendi.')
          : type === 'open'
            ? t('Teşekkürler! Mekanın açık olduğu bildirildi.')
            : t('Bildiriminiz alındı, teşekkürler!'),
        'success',
      );
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  /** Profil pencerelerinden bir mekana geçiş */
  const openPlaceFromProfile = (id: string) => {
    setProfileOpen(false);
    setViewUserId(null);
    selectPlace(id);
  };

  const closeRoute = () => {
    routeReq.current = 0;
    setRoute(null);
    setRouteOnly(false);
  };

  const [addIntro, setAddIntro] = useState(false);
  // Web sitesi: Google çerez onayı / reklam engelleyici mesajı açılıştan kısa süre sonra (Android uygulamasında yok)
  useEffect(() => {
    const id = window.setTimeout(loadFundingChoices, 2500);
    return () => window.clearTimeout(id);
  }, []);
  const playSoon = () => toast(t('Android uygulaması çok yakında Google Play\'de. Şimdilik buradan kullanmaya devam et!'), 'info');
  // Ayar: Acil engelli erişimli tuvaleti tercih etsin
  const [preferAccessible, setPreferAccessible] = usePersistentState('tn.acil.erisilebilir', false);
  const openAdd = () => {
    // Girişsiz: önce ne yapılacağını gösteren kısa önizleme, oradan girişe
    if (!auth.user) return setAddIntro(true);
    closeRoute();
    setSelectedId(null);
    setDraftLocation(null);
    setAddOpen(true);
  };

  const closeAdd = () => {
    setAddOpen(false);
    setPicking(false);
    setDraftLocation(null);
    setSheetSnap('peek');
  };

  const handleMapClick = (p: LatLng) => {
    if (picking) {
      setDraftLocation(p);
      return;
    }
    if (markingLocation) {
      setManualLocation(p);
      setRemarking(false);
      toast(t('Konumunuz işaretlendi.'), 'success');
      return;
    }
    if (desktop && selectedId) setSelectedId(null);
    if (sheetSnap === 'full' || sheetSnap === 'half') setSheetSnap('peek');
  };

  const submitDraft = async (draft: PlaceDraft) => {
    try {
      await api('/pending', { method: 'POST', body: draft });
      closeAdd();
      celebrate({ title: t('Önerin alındı!'), text: t('Mekan incelendikten sonra haritada yayınlanacak.') });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  // ---------- Ortak parçalar ----------
  // Liste boşken: yükleniyor (iskelet), yüklenemedi (bağlantı), sonuç yok (filtreleri temizle)
  const clearFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setQuery('');
  };
  const emptyState = loading ? (
    placesError ? (
      <LoadError message={placesError} offline={!online} onRetry={() => void refreshPlaces()} />
    ) : (
      <ListSkeleton />
    )
  ) : (
    <EmptyResults onClear={clearFilters} />
  );

  const noLocationHint =
    !user && !searching && !filters.province && !loading ? (
      <NoLocationHint province={filters.province ?? ''} onProvince={(province) => setFilters({ ...filters, province, district: '' })} onMark={() => setRemarking(true)} />
    ) : null;
  // Konum yokken "En Yakın" sıralaması aslında alfabetik
  const sortLabel = !user && filters.sort === 'distance' ? t('Alfabetik') : SORT_LABELS[filters.sort];
  const nearbyCount = user ? listed.filter((t) => t.distance !== null && t.distance <= 2000).length : 0;
  // "2 km içinde 31 tuvalet" (konum varken ve arama yokken); aksi halde toplam sonuç
  const countLabel =
    user && !searching && !filters.province
      ? t('2 km içinde {v0} tuvalet', { v0: nearbyCount.toLocaleString(locale) })
      : t('{v0} sonuç', { v0: listed.length.toLocaleString(locale) });
  const filterCount = filters.chips.length + (filters.category ? 1 : 0) + (filters.province ? 1 : 0) + (filters.district ? 1 : 0);

  return (
    <div ref={rootRef} className="relative h-[100dvh] w-full overflow-hidden bg-surface text-ink">
      {/* Klavye: harita işaretçilerini atlayıp doğrudan listeye geç */}
      <a
        href="#tuvalet-listesi"
        onClick={(e) => {
          e.preventDefault();
          if (!desktop) setSheetSnap('full');
          requestAnimationFrame(() => document.getElementById('tuvalet-listesi')?.focus());
        }}
        className="sr-only z-[90] rounded-full bg-ink px-4 py-2 text-sm font-bold text-surface focus:not-sr-only focus:absolute focus:left-3 focus:top-3"
      >
        {t('Listeye atla')}
      </a>
      <MapView
        initialCenter={TURKEY_CENTER}
        initialZoom={TURKEY_ZOOM}
        maxBounds={TURKEY_BOUNDS}
        places={markers}
        user={user}
        selectedId={selectedId}
        routeTargetId={route?.placeId ?? null}
        routeMode={route?.mode ?? null}
        route={route?.points ?? null}
        routeApproximate={route?.approximate ?? false}
        onRouteIds={onRouteIds}
        picking={picking}
        pickedLocation={addOpen ? draftLocation : null}
        fly={fly}
        onSelect={selectPlace}
        onMapClick={handleMapClick}
        onReady={onMapReady}
      />

      {/* ---------------- MASAÜSTÜ ---------------- */}
      {desktop && !picking && showPlayBadge() && (
        <div className="absolute right-4 top-4 z-20">
          <PlayBadge variant="full" onSoon={playSoon} />
        </div>
      )}
      {desktop && !picking && (
        <Sidebar
          notice={noLocationHint}
          staleLabel={staleLabel}
          places={listed}
          filters={filters}
          onFiltersChange={setFilters}
          query={query}
          onQueryChange={setQuery}
          selectedId={selectedId}
          hasLocation={Boolean(user)}
          onSelect={selectPlace}
          onEmergency={startEmergency}
          onRoute={navigateTo}
          onToggleFavorite={toggleFavorite}
          onRouteIds={onRouteIds}
          onOpenProfile={() => setProfileOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          empty={emptyState}
        />
      )}

      {/* ---------------- MOBİL ---------------- */}
      {!desktop && !picking && !route && !selected && (
        // Boş orta alan haritaya dokunmayı engellemesin: yalnızca butonlar tıklanabilir
        <div className="pointer-events-none absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-20 flex items-center gap-2.5 [&>*]:pointer-events-auto">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label={t('Ayarlar')}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface text-ink shadow-float transition active:scale-95"
          >
            <SettingsIcon size={21} />
          </button>
          {showPlayBadge() && <PlayBadge variant="compact" onSoon={playSoon} />}
          <div className="ml-auto">
            <AccountButton variant="bar" onOpenProfile={() => setProfileOpen(true)} />
          </div>
        </div>
      )}

      {!picking && (
        <FloatingControls
          desktop={desktop}
          filters={filters}
          onFiltersChange={setFilters}
          onLocate={locateMe}
          onAdd={openAdd}
          onZoom={zoom}
          bottom={(sheetSnap === 'full' ? heights.half : heights[sheetSnap]) + 16}
          hidden={!desktop && (sheetSnap === 'full' || Boolean(route) || Boolean(selected))}
        />
      )}

      {!desktop && (
        <BottomSheet
          snap={picking ? 'hidden' : sheetSnap}
          onSnapChange={setSheetSnap}
          onRefresh={async () => {
            await refreshPlaces();
            haptic('success');
          }}
          containerHeight={H}
          header={
            <div className="flex items-end justify-between px-5 pb-3 pt-1">
              <div>
                <h2 className="text-lg font-extrabold leading-tight">{t('Yakındaki Tuvaletler')}</h2>
                <p className="mt-0.5 text-xs font-medium text-ink-muted" role="status" aria-live="polite">
                  {staleLabel ?? (
                    <>
                      {countLabel} · {sortLabel}
                      {filterCount > 0 && ` · ${filterCount} filtre`}
                    </>
                  )}
                </p>
              </div>
              <span className="flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-ink-soft">
                <MapPin size={12} className={user ? 'text-blue-600' : 'text-ink-muted'} /> {user ? t('Konumunuz') : t('Konum yok')}
              </span>
            </div>
          }
          tab={
            <button
              type="button"
              onClick={startEmergency}
              aria-label={t('Acil: en uygun tuvaleti bul')}
              className="flex h-11 items-center gap-2 rounded-full bg-red-600 px-4 text-sm font-bold text-white transition-colors hover:bg-red-700"
            >
              <Siren size={18} /> {t('Acil')}
            </button>
          }
        >
          <div id="tuvalet-listesi" tabIndex={-1} aria-label={t('Tuvalet listesi')} className="px-4 pb-3 pt-1.5 outline-none">
            <SearchBox value={query} onChange={setQuery} onFocus={() => setSheetSnap('full')} />
          </div>
          {noLocationHint && <div className="px-4">{noLocationHint}</div>}
          {listed.length === 0 ? (
            <div className={loading && !placesError ? 'px-4 pb-6' : ''}>{emptyState}</div>
          ) : (
            <div className="px-4 pb-6">
              <ul className="space-y-2.5">
                {sheetList.visible.map((p, i) => (
                  <Fragment key={p.id}>
                    <ToiletListItem place={p} active={p.id === selectedId} onSelect={selectPlace} onRoute={navigateTo} onToggleFavorite={toggleFavorite} onRouteBadge={onRouteIds.has(p.id)} />
                    {/* Web reklamı: 3. mekandan sonra, sonra her 10 mekanda bir (son öğeden sonra değil) */}
                    {listAdAfter(i + 1) && i < sheetList.visible.length - 1 && <AdSlot as="li" slot={AD_SLOTS.list} />}
                  </Fragment>
                ))}
              </ul>
              <ShowMore hidden={sheetList.hidden} onMore={sheetList.more} />
            </div>
          )}
        </BottomSheet>
      )}

      {/* Konum seçme modu */}
      {picking && (
        <div
          className={`absolute z-40 animate-slide-down rounded-3xl bg-night p-4 text-white shadow-float ${
            desktop ? 'left-1/2 top-4 w-[440px] -translate-x-1/2' : 'inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))]'
          }`}
        >
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-onbrand">
              <Crosshair size={20} />
            </span>
            <div className="flex-1">
              <p className="font-bold">{t('Konumu seçin')}</p>
              <p className="text-xs text-white/70">
                {draftLocation ? t('İsterseniz başka bir noktaya dokunarak değiştirin.') : t('Tuvaletin bulunduğu noktaya haritada dokunun.')}
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setPicking(false)} className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 py-2.5 text-sm font-bold">
              <X size={15} /> {t('Geri')}
            </button>
            <button
              type="button"
              disabled={!draftLocation}
              onClick={() => setPicking(false)}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-brand py-2.5 text-sm font-bold text-onbrand disabled:opacity-40"
            >
              <Check size={15} /> {t('Bu konumu kullan')}
            </button>
          </div>
        </div>
      )}

      {route && routePlace && !picking && route.mode === 'emergency' && (
        <EmergencyCard
          place={routePlace}
          route={route}
          desktop={desktop}
          onClose={closeRoute}
          onGo={() => setRoute((r) => (r ? { ...r, mode: 'navigate' } : r))}
          reason={emergencyReason(views, routePlace, 2000, { preferAccessible })}
          onShowSkipped={() => {
            const skipped = emergencyReason(views, routePlace, 2000, { preferAccessible }).skipped;
            if (skipped) void startRoute(skipped, 'emergency');
          }}
          onDetails={() => {
            const id = routePlace.id;
            closeRoute();
            selectPlace(id);
          }}
        />
      )}

      {route && routePlace && !picking && route.mode === 'navigate' && (
        <RouteCard
          place={routePlace}
          route={route}
          desktop={desktop}
          onRouteCount={onRouteIds.size}
          routeOnly={routeOnly}
          onToggleRouteOnly={setRouteOnly}
          onFinish={() => setArrivalId(route.placeId)}
          near={Boolean(gps.position && distanceMeters(gps.position, routePlace) <= 100)}
        />
      )}

      {selected && !picking && !addOpen && (
        <PlaceDetail key={selected.id} place={selected} desktop={desktop} onClose={closeDetail} onVoted={onVoted} onRoute={navigateTo} onToggleFavorite={toggleFavorite} onReport={reportStatus} onOpenUser={setViewUserId} onToast={toast} onCelebrate={celebrate} />
      )}

      {gps.status === 'prompt' && !picking && !addOpen && !route && !selected && (
        <LocationPrime
          desktop={desktop}
          onAllow={gps.retry}
          onLater={() => {
            setLocationDeclined(true);
            gps.dismiss();
          }}
        />
      )}

      {/* Liste tam açıkken (mobil) uyarı aramayı kapatmasın: aynı bilgi listenin üstünde de var */}
      {markingLocation && !picking && !addOpen && !route && (desktop || sheetSnap !== 'full') && (
        <LocationBanner
          desktop={desktop}
          title={
            manualLocation
              ? t('Konumunuzu yeniden işaretleyin')
              : locationDeclined
                ? t('Konumunuzu haritada işaretleyin.')
                : gpsUnavailable
                  ? t('Konumunuza erişemedik.')
                  : t('Konumunuz henüz alınamadı.')
          }
          onRetry={gps.retry}
          onCancel={remarking ? () => setRemarking(false) : undefined}
        />
      )}

      <Toasts toasts={toasts} desktop={desktop} onDismiss={dismissToast} />

      {celebration && <Celebration data={celebration} onDone={endCelebration} />}

      {/* Mobil tarayıcıda: ana ekrana ekleyip tam ekran kullanma yönlendirmesi (bir iş akışı açıkken gizli) */}
      {!desktop && <InstallBanner hidden={addOpen || picking || Boolean(selected) || Boolean(route) || settingsOpen} />}

      {addIntro && !auth.user && (
        <AddIntro
          onClose={() => setAddIntro(false)}
          onContinue={() => {
            setAddIntro(false);
            auth.openAuth('login');
          }}
        />
      )}

      {arrivalPlace && (
        <ArrivalModal
          place={arrivalPlace}
          onSkip={() => {
            setArrivalId(null);
            closeRoute();
          }}
          onDone={(updated, contributions) => {
            replacePlace(updated);
            recordEvaluation();
            setArrivalId(null);
            closeRoute();
            celebrate({ title: t('Katkın için teşekkürler!'), text: t('Değerlendirmen diğer kullanıcılara yol gösterecek.'), contributions });
          }}
          onError={(msg) => toast(msg, 'error')}
        />
      )}

      <AuthModal onWelcome={(name) => toast(t('Hoş geldin, {name}!', { name }), 'success')} />

      {profileOpen && auth.user && (
        <ProfileModal onClose={() => setProfileOpen(false)} onOpenPlace={openPlaceFromProfile} onOpenPublic={setViewUserId} onToast={toast} onDataDeleted={() => void refreshPlaces()} />
      )}
      {viewUserId !== null && <UserProfileModal userId={viewUserId} onClose={() => setViewUserId(null)} onOpenPlace={openPlaceFromProfile} />}

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        placeCount={places?.length ?? 0}
        myVoteCount={places?.filter((p) => p.myVote).length ?? 0}
        theme={theme}
        onThemeChange={setTheme}
        preferAccessible={preferAccessible}
        onPreferAccessible={setPreferAccessible}
      />

      {addOpen && (
        <AddToiletModal
          visible={!picking}
          desktop={desktop}
          location={draftLocation}
          onRequestPick={() => setPicking(true)}
          onUseMyLocation={() => (user ? setDraftLocation({ ...user }) : toast(t('Konumunuz henüz bilinmiyor; haritadan seçin.')))}
          onClose={closeAdd}
          onSubmit={submitDraft}
        />
      )}
    </div>
  );
}
