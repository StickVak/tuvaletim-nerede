/**
 * Hareket ve dokunsal geri bildirim yardımcıları.
 *
 * - Sistemde "hareketi azalt" açıksa (prefers-reduced-motion) animasyonlar index.css'te kapanır; JS ile başlatılan
 *   geçişler (rota çizimi, sayfa geçişi) de buradaki reducedMotion() ile atlanır.
 * - Titreşim yalnızca destekleyen cihazlarda (Android / Chrome, Play uygulaması) çalışır; desteklemeyende sessizce atlanır.
 */
import { flushSync } from 'react-dom';

export const reducedMotion = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** Titreşim kalıpları (ms): kısa dokunuş, seçim, başarı, uyarı, güçlü (Acil) */
export const HAPTICS = {
  tap: 8,
  select: 12,
  success: [14, 60, 24],
  warning: [28, 50, 28],
  heavy: [30, 40, 50],
} as const satisfies Record<string, number | readonly number[]>;

export type HapticKind = keyof typeof HAPTICS;

export function haptic(kind: HapticKind = 'tap'): void {
  try {
    const p = HAPTICS[kind];
    navigator.vibrate?.(typeof p === 'number' ? p : [...p]);
  } catch {
    /* desteklenmiyor */
  }
}

type DocWithVT = Document & { startViewTransition?: (cb: () => void) => unknown };

/**
 * Görünüm geçişi (View Transitions API): aynı view-transition-name'i taşıyan öğe eski ve yeni durum arasında
 * yumuşakça biçim değiştirir (liste kartının fotoğrafı → ayrıntı sayfasının fotoğrafı). Desteklenmiyorsa ya da hareket
 * azaltılmışsa güncelleme doğrudan yapılır.
 *
 * source: eski durumdaki öğe — yalnızca geçiş anında `name` alır, yeni durum çizilmeden önce adı geri alınır
 * (aynı ad iki öğede olursa tarayıcı geçişi iptal eder).
 */
export function morphTransition(update: () => void, source?: HTMLElement | null, name = 'tn-photo'): void {
  const doc = document as DocWithVT;
  if (!doc.startViewTransition || reducedMotion() || !source) {
    update();
    return;
  }
  source.style.setProperty('view-transition-name', name);
  doc.startViewTransition(() => {
    source.style.removeProperty('view-transition-name');
    flushSync(update);
  });
}

/** Panel sınırların dışına çekilince esner: taşan kısmın yalnızca %30'u izlenir (en az 40 px kalır) */
export function rubberBand(h: number, min: number, max: number, k = 0.3): number {
  if (h > max) return max + (h - max) * k;
  if (h < min) return Math.max(min - (min - h) * k, 40);
  return h;
}
