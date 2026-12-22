/**
 * Web sitesi reklamları (Google AdSense). Android uygulamasında (Capacitor WebView) AdSense yasak: orada AdMob kullanılır.
 * Betikler sayfaya statik olarak konmaz:
 * - Çerez onayı / reklam engelleyici mesajı (Funding Choices): açılıştan ~2,5 sn sonra ya da ilk reklam alanında.
 * - adsbygoogle.js: ilk reklam alanı görünür olduğunda, bir kez.
 * Satır içi betik yok; panelin verdiği "googlefcPresent" kodu burada TS olarak (CSP'ye hash eklemeye gerek kalmaz).
 */
import { ADS_ENABLED, ADSENSE_CLIENT, ADSENSE_SCRIPT_URL, ADSENSE_SLOTS, FUNDING_CHOICES_URL } from '../../server/adsense.js';
import { isNativeApp } from './nativeAuth';

export const AD_CLIENT = ADSENSE_CLIENT;
export const AD_SLOTS = ADSENSE_SLOTS;

export const webAdsOn = (): boolean => ADS_ENABLED && typeof window !== 'undefined' && !isNativeApp();

function addScript(src: string, crossOrigin = false) {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  if (crossOrigin) s.crossOrigin = 'anonymous';
  document.head.appendChild(s);
}

let fcLoaded = false;
/** Google "Gizlilik ve mesajlar": çerez onayı ve reklam engelleyici geri kazanım mesajı */
export function loadFundingChoices() {
  if (fcLoaded || !webAdsOn()) return;
  fcLoaded = true;
  addScript(FUNDING_CHOICES_URL);
  const signal = () => {
    if ((window.frames as unknown as Record<string, unknown>)['googlefcPresent']) return;
    if (!document.body) return void setTimeout(signal, 0);
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'width: 0; height: 0; border: none; z-index: -1000; left: -1000px; top: -1000px; display: none;';
    iframe.name = 'googlefcPresent';
    document.body.appendChild(iframe);
  };
  signal();
}

let adsLoaded = false;
/** adsbygoogle.js (ilk reklam alanı görünürken) */
export function loadAdSense() {
  if (adsLoaded || !webAdsOn()) return;
  adsLoaded = true;
  loadFundingChoices();
  addScript(ADSENSE_SCRIPT_URL, true);
}

/** Listede reklam: 3. mekandan sonra, sonra her 10 mekanda bir */
export const listAdAfter = (i: number): boolean => i >= 3 && (i - 3) % 10 === 0;
