import { useEffect, useRef, useState } from 'react';
import { AD_CLIENT, loadAdSense, webAdsOn } from '../lib/webAds';
import { t } from '../lib/i18n';

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

type Status = 'pending' | 'filled' | 'unfilled';

/**
 * Web sitesi reklam alanı (AdSense görüntülü reklam). Android uygulamasında ya da birim numarası yokken hiçbir şey çizmez.
 *
 * - Kapalı başlar (yükseklik 0, ekran okuyucudan gizli); Google reklamı doldurunca (data-ad-status="filled") açılır,
 *   dolduramazsa ("unfilled") tamamen kaldırılır: onay beklerken boş beyaz kutu yanıp sönmez.
 * - Duyarlı biçim (data-ad-format="auto") KULLANILMAZ: AdSense üst öğelere "height: auto !important" yazıp mobil alt
 *   panelin yüksekliğini eziyordu. Bunun yerine sabit yükseklik ve push'tan hemen önce piksel genişlik verilir; yine de
 *   bir ataya bu stil yazılırsa eski değerine döndürülür.
 */
export default function AdSlot({ slot, as = 'div', height = 100, className = '' }: { slot: string; as?: 'div' | 'li'; height?: number; className?: string }) {
  const box = useRef<HTMLElement>(null);
  const ins = useRef<HTMLModElement>(null);
  const [status, setStatus] = useState<Status>('pending');
  const on = webAdsOn() && /^\d{10}$/.test(slot);

  useEffect(() => {
    if (!on || !box.current || !ins.current) return;
    const outer = box.current;
    const el = ins.current;
    let pushed = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (pushed || !entries.some((e) => e.isIntersecting)) return;
        pushed = true;
        io.disconnect();
        // Kart iç genişliği (dış genişlik − iki yanda 12 px)
        const w = Math.max(120, Math.floor((outer.parentElement?.clientWidth ?? outer.clientWidth) - 24));
        el.style.width = `${w}px`;
        loadAdSense();
        try {
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch {
          setStatus('unfilled');
        }
      },
      { rootMargin: '300px' },
    );
    io.observe(outer);
    const statusObs = new MutationObserver(() => {
      const s = el.getAttribute('data-ad-status');
      if (s === 'filled' || s === 'unfilled') setStatus(s);
    });
    statusObs.observe(el, { attributes: true, attributeFilter: ['data-ad-status'] });
    // Güvenlik: AdSense atalara "height: auto !important" yazarsa geri al (alt panel yüksekliği bozulmasın)
    const guard = new MutationObserver((records) => {
      for (const r of records) {
        const target = r.target as HTMLElement;
        if (!/height:\s*auto\s*!important/i.test(target.getAttribute('style') ?? '')) continue;
        if (r.oldValue != null) target.setAttribute('style', r.oldValue);
        else target.removeAttribute('style');
      }
    });
    for (let a = outer.parentElement; a && a !== document.body; a = a.parentElement) {
      guard.observe(a, { attributes: true, attributeFilter: ['style'], attributeOldValue: true });
    }
    return () => {
      io.disconnect();
      statusObs.disconnect();
      guard.disconnect();
    };
  }, [on]);

  if (!on || status === 'unfilled') return null;
  const Tag = as;
  const open = status === 'filled';
  return (
    <Tag
      ref={box as never}
      aria-hidden={open ? undefined : true}
      aria-label={open ? t('Reklam') : undefined}
      style={open ? undefined : { height: 0, margin: 0, overflow: 'hidden', padding: 0, border: 0 }}
      className={`list-none overflow-hidden rounded-3xl bg-card p-3 ring-1 ring-line ${className}`}
    >
      <span className="mb-1 block text-xs font-semibold text-ink-muted">{t('Reklam')}</span>
      <ins ref={ins} className="adsbygoogle" style={{ display: 'inline-block', height }} data-ad-client={AD_CLIENT} data-ad-slot={slot} />
    </Tag>
  );
}
