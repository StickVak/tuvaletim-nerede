import { MapPin, ShieldCheck } from 'lucide-react';
import { haptic } from '../lib/motion';
import { t } from '../lib/i18n';

interface Props {
  desktop: boolean;
  onAllow: () => void;
  onLater: () => void;
}

/**
 * Konum izni hazırlığı: tarayıcının izin penceresinden önce neden istendiği anlatılır (nabız gibi atan pin).
 * "Konumumu kullan" → tarayıcı izni; "Şimdi değil" → haritada elle işaretleme.
 */
export default function LocationPrime({ desktop, onAllow, onLater }: Props) {
  return (
    <div
      role="dialog"
      // Konum izni metni arama sonucu özetine girmesin
      data-nosnippet=""
      aria-labelledby="loc-prime-title"
      className={`absolute z-40 animate-slide-down rounded-[28px] bg-surface p-5 text-ink shadow-float ring-1 ring-line ${
        desktop ? 'left-[432px] top-4 w-[400px]' : 'inset-x-4 top-[calc(max(1rem,env(safe-area-inset-top))+60px)]'
      }`}
    >
      <div className="flex items-center gap-4">
        <span className="relative flex h-14 w-14 shrink-0 items-center justify-center">
          <span className="tn-locate-ring" />
          <span className="tn-locate-ring is-late" />
          <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-brand text-onbrand shadow-float">
            <MapPin size={24} />
          </span>
        </span>
        <div>
          <p id="loc-prime-title" className="text-base font-extrabold leading-tight">
            {t('Yakınındaki tuvaletleri bulalım')}
          </p>
          <p className="mt-1 text-sm text-ink-soft">{t('En yakın ve en temiz tuvaleti göstermek için konumuna ihtiyacımız var.')}</p>
        </div>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
        <ShieldCheck size={14} className="shrink-0 text-green-600" /> {t('Konumun yalnızca telefonunda kullanılır, sunucumuzda saklanmaz.')}
      </p>
      <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
        <button
          type="button"
          onClick={() => {
            haptic('select');
            onAllow();
          }}
          className="rounded-2xl bg-brand py-3 text-sm font-extrabold text-onbrand active:scale-[.98]"
        >
          {t('Konumumu kullan')}
        </button>
        <button type="button" onClick={onLater} className="rounded-2xl bg-card px-4 py-3 text-sm font-bold text-ink-soft">
          {t('Şimdi değil')}
        </button>
      </div>
    </div>
  );
}
