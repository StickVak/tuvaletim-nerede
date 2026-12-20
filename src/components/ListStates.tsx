import { RotateCw, SearchX, WifiOff } from 'lucide-react';
import Logo from './Logo';
import { PROVINCES } from '../lib/turkey';
import { t } from '../lib/i18n';

/** Liste yüklenirken: kart taslakları üzerinde ışık geçer (iskelet / shimmer) */
export function ListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <ul className="space-y-2.5" aria-busy="true" aria-label={t('Mekanlar yükleniyor')}>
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
export function EmptyResults({ onClear, hint = t('Aramayı veya filtreleri değiştirmeyi deneyin.') }: { onClear?: () => void; hint?: string }) {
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
      <p className="mt-4 font-bold">{t('Sonuç bulunamadı')}</p>
      <p className="mt-1 text-sm text-ink-muted">{hint}</p>
      {onClear && (
        <button type="button" onClick={onClear} className="mt-4 rounded-full bg-brand px-4 py-2 text-sm font-bold text-onbrand active:scale-95">
          {t('Filtreleri temizle')}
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
      <p className="mt-4 font-bold">{offline ? t('İnternet bağlantısı yok') : t('Mekanlar yüklenemedi')}</p>
      <p className="mt-1 text-sm text-ink-muted">{offline ? t('Bağlantı gelince liste kendiliğinden yenilenir.') : message || t('Lütfen biraz sonra tekrar deneyin.')}</p>
      <button type="button" onClick={onRetry} className="mt-4 flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-bold text-onbrand active:scale-95">
        <RotateCw size={15} /> {t('Tekrar dene')}
      </button>
    </div>
  );
}

/** Konum yokken listenin üstünde: liste alfabetik; bir il seçin ya da haritada konumunuza dokunun */
export function NoLocationHint({ province, onProvince, onMark }: { province: string; onProvince: (province: string) => void; onMark: () => void }) {
  return (
    <div className="mb-3 rounded-2xl bg-card p-3 text-sm ring-1 ring-line" role="note">
      <p className="font-bold text-ink">{t('Konumunuz bilinmiyor')}</p>
      <p className="mt-0.5 text-ink-soft">{t('Liste şimdilik alfabetik. Yakındakileri görmek için bir il seçin ya da haritada konumunuzu işaretleyin.')}</p>
      <div className="mt-2 flex gap-2">
        <select
          value={province}
          onChange={(e) => onProvince(e.target.value)}
          aria-label={t('İl seçin')}
          className="min-w-0 flex-1 cursor-pointer rounded-xl bg-surface px-3 py-2 text-sm font-bold text-ink ring-1 ring-line"
        >
          <option value="">{t('İl seçin')}</option>
          {PROVINCES.map((p) => (
            <option key={p.plaka} value={p.il}>
              {p.il}
            </option>
          ))}
        </select>
        <button type="button" onClick={onMark} className="shrink-0 rounded-xl bg-brand px-3 py-2 text-sm font-bold text-onbrand">
          {t('Konumumu işaretle')}
        </button>
      </div>
    </div>
  );
}
