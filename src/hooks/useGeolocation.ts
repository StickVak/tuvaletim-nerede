import { useCallback, useEffect, useState } from 'react';
import type { LatLng } from '../types';

/**
 * prompt: tarayıcı henüz sormadı — önce uygulamanın kendi açıklaması gösterilir (LocationPrime), kullanıcı "Konumumu
 * kullan" deyince tarayıcı izni istenir (izin verme oranı artar; "Şimdi değil" → elle işaretleme).
 */
export type GeoStatus = 'prompt' | 'pending' | 'granted' | 'denied' | 'unsupported';

type PermissionsLike = { query: (d: { name: 'geolocation' }) => Promise<{ state: string }> };

/** Tarayıcının gerçek konumunu izler. Reddedilir/alınamazsa status 'denied'; retry() yeniden dener. */
export function useGeolocation() {
  const [position, setPosition] = useState<LatLng | null>(null);
  const [status, setStatus] = useState<GeoStatus>('geolocation' in navigator ? 'pending' : 'unsupported');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    let id: number | null = null;
    let cancelled = false;
    const watch = () => {
      if (cancelled) return;
      id = navigator.geolocation.watchPosition(
        (p) => {
          setPosition({ lat: p.coords.latitude, lng: p.coords.longitude });
          setStatus('granted');
        },
        () => setStatus((s) => (s === 'granted' ? s : 'denied')),
        { enableHighAccuracy: true, maximumAge: 15000, timeout: 12000 },
      );
    };
    // İlk açılış: izin henüz sorulmadıysa önce açıklama ekranı (kullanıcının dokunuşuyla retry() → izin istenir)
    const perms = (navigator as Navigator & { permissions?: PermissionsLike }).permissions;
    if (attempt === 0 && perms?.query) {
      perms
        .query({ name: 'geolocation' })
        .then((r) => (r.state === 'prompt' ? !cancelled && setStatus('prompt') : watch()))
        .catch(watch);
    } else watch();
    return () => {
      cancelled = true;
      if (id !== null) navigator.geolocation.clearWatch(id);
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setStatus('pending');
    setAttempt((a) => a + 1);
  }, []);

  /** "Şimdi değil": izin istenmez, konum haritada elle işaretlenir */
  const dismiss = useCallback(() => setStatus((s) => (s === 'prompt' ? 'denied' : s)), []);

  return { position, status, retry, dismiss };
}
