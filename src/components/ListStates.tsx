import { RotateCw, SearchX, WifiOff } from 'lucide-react';
import Logo from './Logo';

/** Liste yüklenirken: kart taslakları üzerinde ışık geçer (iskelet / shimmer) */
export function ListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <ul className="space-y-2.5" aria-busy="true" aria-label="Mekanlar yükleniyor">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex gap-3 rounded-3xl bg-card p-2.5" style={{ opacity: 1 - i * 0.18 }}>
          <div className="tn-skeleton h-[76px] w-[76px] shrink-0 rounded-2xl" />
          <div className="flex flex-1 flex-col justify-center gap-2 py-1">
            <div className="tn-skeleton h-3.5 w-3/4 rounded-full" />
            <div className="tn-skeleton h-3 w-1/2 rounded-full" />
            <div className="tn-skeleton h-3 w-1/3 rounded-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Arama / filtre sonucu boş: süzülen logo + büyüteç */
export function EmptyResults({ onClear, hint = 'Aramayı veya filtreleri değiştirmeyi deneyin.' }: { onClear?: () => void; hint?: string }) {
  return (
    <div className="flex flex-col items-center px-8 py-10 text-center">
      <div className="relative">
        <div className="tn-float">
          <Logo size={64} />
        </div>
        <span className="absolute -bottom-1 -right-2 flex h-8 w-8 items-center justify-center rounded-full bg-night text-white shadow-float">
          <SearchX size={16} />
        </span>
      </div>
      <p className="mt-4 font-bold">Sonuç bulunamadı</p>
      <p className="mt-1 text-sm text-ink-muted">{hint}</p>
      {onClear && (
        <button type="button" onClick={onClear} className="mt-4 rounded-full bg-brand px-4 py-2 text-sm font-bold text-onbrand active:scale-95">
          Filtreleri temizle
        </button>
      )}
    </div>
  );
}

/** Mekanlar yüklenemedi (çoğunlukla bağlantı yok): yeniden dene */
export function LoadError({ message, offline, onRetry }: { message?: string | null; offline?: boolean; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center px-8 py-10 text-center" role="alert">
      <div className="tn-float flex h-16 w-16 items-center justify-center rounded-3xl bg-card text-ink-muted">
        <WifiOff size={30} />
      </div>
      <p className="mt-4 font-bold">{offline ? 'İnternet bağlantısı yok' : 'Mekanlar yüklenemedi'}</p>
      <p className="mt-1 text-sm text-ink-muted">{offline ? 'Bağlantı gelince liste kendiliğinden yenilenir.' : message || 'Lütfen biraz sonra tekrar deneyin.'}</p>
      <button type="button" onClick={onRetry} className="mt-4 flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-bold text-onbrand active:scale-95">
        <RotateCw size={15} /> Tekrar dene
      </button>
    </div>
  );
}
