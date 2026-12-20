import { useCallback, useEffect, useState } from 'react';
import type { Place } from '../types';
import { api } from '../api';
import { expandPlaces, withRows, type CompactPlaces } from '../lib/compactPlaces';

// Son başarılı liste çevrimdışı kullanım için Cache Storage'da tutulur (localStorage için fazla büyük)
const OFFLINE_CACHE = 'tn-data-v1';
const OFFLINE_KEY = '/__offline/places.json';

async function saveOffline(data: CompactPlaces) {
  try {
    if (typeof caches === 'undefined') return;
    const cache = await caches.open(OFFLINE_CACHE);
    await cache.put(OFFLINE_KEY, new Response(JSON.stringify({ savedAt: Date.now(), data }), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    /* depolama dolu ya da kapalı: çevrimdışı liste olmadan devam */
  }
}

async function loadOffline(): Promise<{ savedAt: number; data: CompactPlaces } | null> {
  try {
    if (typeof caches === 'undefined') return null;
    const res = await (await caches.open(OFFLINE_CACHE)).match(OFFLINE_KEY);
    return res ? ((await res.json()) as { savedAt: number; data: CompactPlaces }) : null;
  } catch {
    return null;
  }
}

/**
 * Mekan listesi. Kullanıcı değişince (myVote için) yeniden yüklenir.
 * Sunucuya ulaşılamazsa son kaydedilen liste gösterilir; staleAt o listenin kaydedildiği zamandır (yoksa null).
 */
export function usePlaces(userId: number | null) {
  const [places, setPlaces] = useState<Place[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [staleAt, setStaleAt] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      // On binlerce OSM camisi/AVM'si: kompakt biçim; Cloudflare'de düz satırlar ayrı statik dosyada (withRows)
      const data = await withRows(await api<CompactPlaces>('/places?compact=1'));
      setPlaces(expandPlaces(data));
      setError(null);
      setStaleAt(null);
      void saveOffline(data);
    } catch (e) {
      const saved = await loadOffline();
      if (saved) {
        setPlaces((cur) => cur ?? expandPlaces(saved.data));
        setStaleAt((cur) => cur ?? saved.savedAt);
        setError(null);
      } else {
        setError((e as Error).message);
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, userId]);

  /** Oy sonrası sunucunun döndürdüğü güncel mekanı listeye yazar */
  const replace = useCallback((place: Place) => setPlaces((ps) => ps?.map((p) => (p.id === place.id ? place : p))), []);

  return { places, error, staleAt, refresh, replace };
}
