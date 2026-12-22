import { useEffect, useRef, useState } from 'react';
import { AD_CLIENT, loadAdSense, webAdsOn } from '../lib/webAds';
import { t } from '../lib/i18n';

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

/**
 * Web sitesi reklam alanı (AdSense görüntülü reklam). Görünür olunca (300 px önceden) betik yüklenir ve reklam istenir;
 * Google reklam dolduramazsa (data-ad-status="unfilled") alan tamamen gizlenir. Android uygulamasında ya da birim
 * numarası yokken hiçbir şey çizmez.
 */
export default function AdSlot({ slot, as = 'div', className = '' }: { slot: string; as?: 'div' | 'li'; className?: string }) {
  const box = useRef<HTMLElement>(null);
  const ins = useRef<HTMLModElement>(null);
  const [hidden, setHidden] = useState(false);
  const on = webAdsOn() && /^\d{10}$/.test(slot);

  useEffect(() => {
    if (!on || !box.current || !ins.current) return;
    let pushed = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (pushed || !entries.some((e) => e.isIntersecting)) return;
        pushed = true;
        io.disconnect();
        loadAdSense();
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch {
          setHidden(true);
        }
      },
      { rootMargin: '300px' },
    );
    io.observe(box.current);
    const mo = new MutationObserver(() => {
      if (ins.current?.getAttribute('data-ad-status') === 'unfilled') setHidden(true);
    });
    mo.observe(ins.current, { attributes: true, attributeFilter: ['data-ad-status'] });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [on]);

  if (!on || hidden) return null;
  const Tag = as;
  return (
    <Tag ref={box as never} className={`list-none overflow-hidden rounded-3xl bg-card p-2.5 ring-1 ring-line ${className}`} aria-label={t('Reklam')}>
      <span className="mb-1 block px-1 text-xs font-semibold text-ink-muted">{t('Reklam')}</span>
      <ins
        ref={ins}
        className="adsbygoogle block"
        style={{ display: 'block' }}
        data-ad-client={AD_CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </Tag>
  );
}
