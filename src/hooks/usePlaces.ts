import { useCallback, useEffect, useState } from 'react';
import type { Place } from '../types';
import { api } from '../api';
import { expandPlaces, withRows, type CompactPlaces } from '../lib/compactPlaces';

/** Mekan listesi. Kullanıcı değişince (myVote için) yeniden yüklenir. */
export function usePlaces(userId: number | null) {
  const [places, setPlaces] = useState<Place[] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      // On binlerce OSM camisi/AVM'si: kompakt biçim; Cloudflare'de düz satırlar ayrı statik dosyada (withRows)
      setPlaces(expandPlaces(await withRows(await api<CompactPlaces>('/places?compact=1'))));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, userId]);

  /** Oy sonrası sunucunun döndürdüğü güncel mekanı listeye yazar */
  const replace = useCallback((place: Place) => setPlaces((ps) => ps?.map((p) => (p.id === place.id ? place : p))), []);

  return { places, error, refresh, replace };
}
