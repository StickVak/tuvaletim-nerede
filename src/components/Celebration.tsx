import { useEffect, useMemo, useState } from 'react';
import { reducedMotion } from '../lib/motion';
import { t } from '../lib/i18n';

export interface CelebrationData {
  id: number;
  title: string;
  text?: string;
  /** Toplam katkı: bir öncekinden sayarak artar, "+1 katkı" rozeti fırlar */
  contributions?: number;
}

const COLORS = ['#FFD60A', '#FFC300', '#16A34A', '#2563EB', '#EF4444', '#1A1A1A'];
const PIECES = 26;
const SHOW_MS = 2300;

/** Sayı: from → to, ~0.6 sn (hareket azaltılmışsa doğrudan) */
function useCountUp(to: number | undefined, delayMs: number) {
  const [n, setN] = useState(to === undefined ? undefined : Math.max(to - 1, 0));
  useEffect(() => {
    if (to === undefined) return;
    if (reducedMotion()) return setN(to);
    const from = Math.max(to - 1, 0);
    let raf = 0;
    const start = performance.now() + delayMs;
    const step = (now: number) => {
      const p = Math.min(Math.max((now - start) / 600, 0), 1);
      setN(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, delayMs]);
  return n;
}

/**
 * Başarı kutlaması (puan verme, varış değerlendirmesi, mekan önerisi): tik çizilir, konfeti saçılır, katkı rozeti
 * fırlar ve toplam sayarak artar. Ekranı kısa süre kaplar; dokununca hemen kapanır.
 */
export default function Celebration({ data, onDone }: { data: CelebrationData; onDone: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const count = useCountUp(data.contributions, 600);
  const pieces = useMemo(
    () =>
      Array.from({ length: PIECES }, (_, i) => {
        const angle = (i / PIECES) * Math.PI * 2 + Math.random() * 0.4;
        const dist = 110 + Math.random() * 90;
        return {
          '--x': `${Math.cos(angle) * dist}px`,
          '--y': `${Math.sin(angle) * dist - 30}px`,
          '--r': `${Math.random() * 540 - 270}deg`,
          '--delay': `${0.15 + Math.random() * 0.15}s`,
          background: COLORS[i % COLORS.length],
          width: i % 3 === 0 ? 6 : 8,
          height: i % 3 === 0 ? 6 : 12,
          borderRadius: i % 3 === 0 ? 999 : 2,
        } as React.CSSProperties;
      }),
    [data.id],
  );

  useEffect(() => {
    const t1 = window.setTimeout(() => setLeaving(true), SHOW_MS);
    const t2 = window.setTimeout(onDone, SHOW_MS + 250);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [data.id, onDone]);

  return (
    <div
      className={`fixed inset-0 z-[80] flex items-center justify-center bg-black/25 ${leaving ? 'tn-celebrate-out' : 'animate-fade-in'}`}
      role="status"
      aria-live="polite"
      onClick={() => {
        setLeaving(true);
        window.setTimeout(onDone, 200);
      }}
    >
      <div className="relative flex w-[min(82vw,320px)] flex-col items-center rounded-[28px] bg-surface px-6 pb-6 pt-8 text-center shadow-float">
        <div className="pointer-events-none absolute left-1/2 top-[68px]" aria-hidden>
          {pieces.map((style, i) => (
            <span key={i} className="tn-confetti" style={style} />
          ))}
        </div>
        <svg width="76" height="76" viewBox="0 0 76 76" className="tn-check-circle" aria-hidden>
          <circle cx="38" cy="38" r="36" fill="#16A34A" />
          <path className="tn-check-path" d="M23 39.5 33.5 50 54 28" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <p className="mt-4 text-lg font-extrabold">{data.title}</p>
        {data.text && <p className="mt-1 text-sm text-ink-soft">{data.text}</p>}
        {data.contributions !== undefined && (
          <div className="mt-4 flex items-center gap-2">
            <span className="tn-badge-pop rounded-full bg-brand px-3 py-1 text-sm font-extrabold text-onbrand">{t('+1 katkı')}</span>
            <span className="text-sm font-semibold text-ink-soft">
              {t('Toplam:')}{' '}<b className="tabular-nums text-ink">{count}</b>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
