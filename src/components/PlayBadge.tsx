import { PLAY_LIVE, PLAY_URL } from '../lib/play';
import { t } from '../lib/i18n';

/** Renkli Google Play üçgeni */
function PlayLogo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 30) / 28} viewBox="0 0 28 30" aria-hidden="true" focusable="false">
      <path d="M1.2.6C.9 1 .7 1.6.7 2.4v25.2c0 .8.2 1.4.5 1.8l.1.1L15.4 15.4v-.3L1.3.5z" fill="#00D7FE" />
      <path d="M20.1 20.1l-4.7-4.7v-.3l4.7-4.7.1.1 5.6 3.2c1.6.9 1.6 2.4 0 3.3l-5.6 3.2z" fill="#FFCE00" />
      <path d="M20.2 20l-4.8-4.8L1.2 29.5c.5.6 1.4.6 2.3.1L20.2 20" fill="#FF3A44" />
      <path d="M20.2 10L3.5.5C2.6 0 1.7.1 1.2.6l14.2 14.2L20.2 10z" fill="#00F076" />
    </svg>
  );
}

/**
 * full: masaüstünde haritanın sağ üstünde siyah rozet · compact: mobil üst satırda yuvarlak düğme.
 * Yayında değilken (PLAY_LIVE = false) düğmedir ve onSoon çağrılır; yayındayken mağaza bağlantısıdır.
 */
export default function PlayBadge({ variant, onSoon }: { variant: 'full' | 'compact'; onSoon: () => void }) {
  const label = PLAY_LIVE ? t('Google Play\'den indir') : t('Android uygulaması Google Play\'de yakında');
  const cls =
    variant === 'full'
      ? 'flex h-12 items-center gap-2.5 rounded-xl bg-black px-3.5 text-left text-white shadow-float ring-1 ring-white/10 transition hover:bg-neutral-900 active:scale-95'
      : 'flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface shadow-float transition active:scale-95';
  const body =
    variant === 'full' ? (
      <>
        <PlayLogo size={22} />
        <span className="leading-none">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-white/80">{PLAY_LIVE ? t('İNDİRİN') : t('ÇOK YAKINDA')}</span>
          <span className="mt-0.5 block text-lg font-bold">Google Play</span>
        </span>
      </>
    ) : (
      <PlayLogo size={20} />
    );
  return PLAY_LIVE ? (
    <a href={PLAY_URL} target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className={cls}>
      {body}
    </a>
  ) : (
    <button type="button" onClick={onSoon} aria-label={label} title={label} className={cls}>
      {body}
    </button>
  );
}
