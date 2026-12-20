import { useRef, useState, type ReactNode } from 'react';
import { haptic, rubberBand } from '../lib/motion';
import Logo from './Logo';
import { t } from '../lib/i18n';

export type SheetSnap = 'hidden' | 'peek' | 'half' | 'full';

interface Props {
  snap: SheetSnap;
  onSnapChange: (s: SheetSnap) => void;
  containerHeight: number;
  header: ReactNode;
  /** Panelin sol üst köşesinden dışarı taşan alan (ACİL butonu) */
  tab?: ReactNode;
  /** Liste en üstteyken aşağı çekilince çağrılır (yenileme bitince çözülür) */
  onRefresh?: () => Promise<unknown>;
  children: ReactNode;
}

export const PEEK_HEIGHT = 172;
const ORDER: Exclude<SheetSnap, 'hidden'>[] = ['peek', 'half', 'full'];
const MIN_DRAG = 90;
/** Bırakınca hafif taşıp yerine oturan yay eğrisi */
const SPRING = 'transition-[height] duration-[420ms] ease-[cubic-bezier(.2,1.15,.35,1)]';
const PULL_TRIGGER = 64;
const PULL_MAX = 96;

export function snapHeights(containerHeight: number) {
  return {
    hidden: 0,
    peek: PEEK_HEIGHT,
    half: Math.round(containerHeight * 0.52),
    full: Math.max(containerHeight - 76, PEEK_HEIGHT),
  } as const;
}

export default function BottomSheet({ snap, onSnapChange, containerHeight, header, tab, onRefresh, children }: Props) {
  const heights = snapHeights(containerHeight);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number; t: number; lastY: number; lastT: number; moved: boolean } | null>(null);
  const height = dragHeight ?? heights[snap];

  const changeSnap = (s: SheetSnap) => {
    if (s !== snap) haptic('tap');
    onSnapChange(s);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-no-drag]')) return;
    const now = performance.now();
    drag.current = { y: e.clientY, h: heights[snap], t: now, lastY: e.clientY, lastT: now, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dy = d.y - e.clientY;
    if (Math.abs(dy) > 4) d.moved = true;
    // Hız son ~80 ms'den ölçülür: yavaşlayıp bırakmak fırlatma sayılmaz
    const now = performance.now();
    if (now - d.lastT > 80) {
      d.lastY = e.clientY;
      d.lastT = now;
    }
    if (d.moved) setDragHeight(rubberBand(d.h + dy, MIN_DRAG, heights.full));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const current = snap === 'hidden' ? 'peek' : snap;
    if (!d.moved) {
      // Dokunma: bir sonraki seviyeye geç
      changeSnap(current === 'full' ? 'peek' : ORDER[ORDER.indexOf(current) + 1]);
      return;
    }
    const h = d.h + (d.y - e.clientY);
    const velocity = (d.lastY - e.clientY) / Math.max(performance.now() - d.lastT, 1); // px/ms, + yukarı
    let target: Exclude<SheetSnap, 'hidden'>;
    if (Math.abs(velocity) > 0.5) {
      const idx = ORDER.indexOf(current);
      target = velocity > 0 ? ORDER[Math.min(idx + 1, 2)] : ORDER[Math.max(idx - 1, 0)];
    } else {
      target = ORDER.reduce((best, s) => (Math.abs(heights[s] - h) < Math.abs(heights[best] - h) ? s : best), 'peek');
    }
    setDragHeight(null);
    changeSnap(target);
  };

  // ---------- Aşağı çekip yenileme (liste en üstteyken) ----------
  const listRef = useRef<HTMLDivElement>(null);
  const pullStart = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const onTouchStart = (e: React.TouchEvent) => {
    pullStart.current = onRefresh && !refreshing && (listRef.current?.scrollTop ?? 1) <= 0 ? e.touches[0].clientY : null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (pullStart.current === null) return;
    const dy = e.touches[0].clientY - pullStart.current;
    if (dy <= 0 || (listRef.current?.scrollTop ?? 0) > 0) {
      setPull(0);
      return;
    }
    const next = Math.min(dy * 0.5, PULL_MAX);
    if (pull < PULL_TRIGGER && next >= PULL_TRIGGER) haptic('select');
    setPull(next);
  };
  const onTouchEnd = async () => {
    if (pullStart.current === null) return;
    pullStart.current = null;
    if (pull >= PULL_TRIGGER && onRefresh) {
      setRefreshing(true);
      setPull(PULL_TRIGGER);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        setPull(0);
      }
    } else setPull(0);
  };
  const pullShown = refreshing ? PULL_TRIGGER : pull;

  return (
    <section
      aria-label={t('Yakındaki tuvaletler paneli')}
      className={`absolute inset-x-0 bottom-0 z-30 flex flex-col rounded-t-[28px] bg-surface shadow-sheet ${dragHeight === null ? SPRING : ''}`}
      style={{ height }}
    >
      {tab && snap !== 'hidden' && <div className="absolute -top-[60px] left-4">{tab}</div>}

      <div
        className="shrink-0 cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className="flex justify-center pb-1 pt-2.5">
          <span className="h-1.5 w-11 rounded-full bg-ink-muted/40" />
        </div>
        {header}
      </div>

      <div
        ref={listRef}
        className="no-scrollbar relative min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={() => void onTouchEnd()}
        onTouchCancel={() => void onTouchEnd()}
      >
        {onRefresh && (
          <div
            aria-hidden={!refreshing}
            role={refreshing ? 'status' : undefined}
            className="flex items-end justify-center overflow-hidden"
            style={{ height: pullShown, transition: pullStart.current === null ? 'height .3s cubic-bezier(.2,1.2,.4,1)' : 'none' }}
          >
            <span
              className={`mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-card shadow-sm ${refreshing ? 'tn-spin' : ''}`}
              style={refreshing ? undefined : { transform: `rotate(${pull * 4}deg) scale(${Math.min(pull / PULL_TRIGGER, 1)})` }}
            >
              <Logo size={24} />
            </span>
            {refreshing && <span className="sr-only">{t('Liste yenileniyor')}</span>}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}
