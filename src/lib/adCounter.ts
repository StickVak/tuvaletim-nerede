/**
 * Tam ekran reklam sıklığı: her N değerlendirmede bir (puan verme / güncelleme, varış değerlendirmesi).
 * Sayaç cihazda (localStorage) tutulur; reklam gösterilince sıfırlanır. Saf mantık: test edilebilir (adCounter.test.ts).
 */
export const ADS_EVERY = 3;
const KEY = 'tn.ads.evaluations';

export interface CounterStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

/** Değerlendirmeyi sayar; reklam sırası geldiyse true döner ve sayacı sıfırlar */
export function countEvaluation(store: CounterStore | null, every = ADS_EVERY): boolean {
  let n = 0;
  try {
    n = Number(store?.getItem(KEY)) || 0;
  } catch {
    /* depolama kapalı */
  }
  n += 1;
  const due = n >= every;
  try {
    store?.setItem(KEY, String(due ? 0 : n));
  } catch {
    /* depolama dolu/kapalı: bu oturumda sayılmaz */
  }
  return due;
}
