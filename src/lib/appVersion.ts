/**
 * Android uygulaması (Google Play, Trusted Web Activity) sürüm denetimi.
 *
 * Uygulama siteyi kendi sürüm numarasıyla açar: /?twa=1&av=<versionCode> (paketlerken "başlangıç adresi"). Sürüm bu
 * sekmenin oturumunda (sessionStorage) tutulur: uygulama içindeki yenilemelerde kalır, aynı telefondaki normal Chrome
 * sekmelerine geçmez (tarayıcıdan girenler hiç denetlenmez). Sunucudaki en düşük sürüm (/api/app/version, yönetici
 * panelden ayarlar) daha büyükse uygulama açılmaz, güncelleme ekranı gösterilir (components/UpdateGate.tsx).
 */
export const ANDROID_PACKAGE = 'com.tuvaletimnerede.app';
export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
const STORAGE_KEY = 'tn.androidVersion';
const PARAMS = ['twa', 'av'];

/** "?twa=1&av=3" → 3; parametre yoksa ya da geçersizse null */
export function parseLaunchVersion(search: string): number | null {
  const p = new URLSearchParams(search);
  const raw = p.get('av');
  if (raw === null || !/^[1-9]\d{0,9}$/.test(raw)) return null;
  return Number(raw);
}

/** Adresten twa/av parametrelerini çıkarır (diğerleri kalır); değişiklik yoksa null */
export function stripLaunchParams(href: string): string | null {
  const url = new URL(href);
  if (!PARAMS.some((k) => url.searchParams.has(k))) return null;
  for (const k of PARAMS) url.searchParams.delete(k);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Yüklü sürüm en düşük sürümden küçükse güncelleme gerekir; sürüm bilinmiyorsa (tarayıcı) asla */
export const needsUpdate = (installed: number | null, minVersion: unknown): boolean =>
  installed !== null && typeof minVersion === 'number' && Number.isInteger(minVersion) && installed < minVersion;

/** Play Store uygulamasını açan Chrome intent adresi; Play Store yoksa web sayfasına düşer */
export const storeIntentUrl = (pkg = ANDROID_PACKAGE): string =>
  `intent://details?id=${pkg}#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`;

/**
 * Açılışta çağrılır: adresteki sürümü oturuma kaydeder, adresi temizler ve bu oturumun uygulama sürümünü döner
 * (Android uygulaması değilse null).
 */
export function launchVersion(win: Window = window): number | null {
  let storage: Storage | null = null;
  try {
    storage = win.sessionStorage;
  } catch {
    /* depolama kapalı */
  }
  const fromUrl = parseLaunchVersion(win.location.search);
  if (fromUrl !== null) {
    try {
      storage?.setItem(STORAGE_KEY, String(fromUrl));
    } catch {
      /* dolu/kapalı depolama: yalnızca bu açılış için geçerli */
    }
    const clean = stripLaunchParams(win.location.href);
    if (clean) win.history.replaceState(win.history.state, '', clean);
    return fromUrl;
  }
  try {
    return parseLaunchVersion(`?av=${storage?.getItem(STORAGE_KEY) ?? ''}`);
  } catch {
    return null;
  }
}
