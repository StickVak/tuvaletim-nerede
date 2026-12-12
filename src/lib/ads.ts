/**
 * AdMob tam ekran (interstitial) reklam — YALNIZCA Android uygulamasında (Capacitor). Tarayıcıda ve web'de hiçbir şey
 * yapmaz. Her 3 değerlendirmede bir, kutlama ekranı kapandıktan sonra kapatılabilir bir reklam gösterilir
 * (Google Play: reklam doğal bir geçişte, işlem bittikten sonra çıkar; beklenmedik anda değil).
 *
 * Reklam birimi sunucudan gelir (/api/app/version → android.admobInterstitialId; Cloudflare değişkeni
 * ADMOB_INTERSTITIAL_ID ya da VITE_ADMOB_INTERSTITIAL_ID): site yeniden derlenmeden değiştirilebilir. Gelmezse derleme
 * değişkeni, o da yoksa Google'ın TEST birimi (gerçek reklam ve gelir yok). Reklam önceden yüklenir.
 */
import { Capacitor } from '@capacitor/core';
import { AdMob, AdmobConsentStatus } from '@capacitor-community/admob';
import { countEvaluation } from './adCounter';

/** Google'ın herkese açık test reklam birimi (gerçek reklam göstermez) */
export const TEST_INTERSTITIAL_ID = 'ca-app-pub-3940256099942544/1033173712';
const BUILD_AD_ID = (import.meta.env.VITE_ADMOB_INTERSTITIAL_ID as string | undefined)?.trim() || null;
const UNIT_RE = /^ca-app-pub-\d{16}\/\d{10}$/;
let AD_ID: string = BUILD_AD_ID || TEST_INTERSTITIAL_ID;
let TESTING = AD_ID === TEST_INTERSTITIAL_ID;

/** Sunucudaki reklam birimi (yoksa derleme değişkeni / test birimi kalır) */
async function loadAdUnit() {
  try {
    const res = await fetch('/api/app/version', { cache: 'no-store' });
    const id = ((await res.json()) as { android?: { admobInterstitialId?: unknown } }).android?.admobInterstitialId;
    if (typeof id === 'string' && UNIT_RE.test(id)) {
      AD_ID = id;
      TESTING = false;
    }
  } catch {
    /* çevrimdışı: eldeki birimle devam */
  }
}

let ready: Promise<boolean> | null = null;
let loaded = false;
let due = false;

const native = () => Capacitor.isNativePlatform();

async function prepare() {
  try {
    await AdMob.prepareInterstitial({ adId: AD_ID, isTesting: TESTING });
    loaded = true;
  } catch (e) {
    loaded = false;
    console.warn('[reklam] yüklenemedi:', (e as Error)?.message ?? e);
  }
}

/** Uygulama açılışında bir kez: AdMob + (gerekiyorsa) Google'ın rıza formu, ardından ilk reklamı önceden yükle */
export function initAds(): Promise<boolean> {
  if (!native()) return Promise.resolve(false);
  ready ??= (async () => {
    try {
      await loadAdUnit();
      await AdMob.initialize({ initializeForTesting: TESTING });
      // AB/Birleşik Krallık kullanıcıları için zorunlu rıza (UMP); Türkiye'de genelde gerekmez
      const info = await AdMob.requestConsentInfo().catch(() => null);
      if (info?.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) await AdMob.showConsentForm().catch(() => null);
      await prepare();
      return true;
    } catch (e) {
      console.warn('[reklam] başlatılamadı:', (e as Error)?.message ?? e);
      return false;
    }
  })();
  return ready;
}

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Değerlendirme tamamlandı: sayar; sırası geldiyse bir sonraki uygun anda (showAdIfDue) reklam gösterilir */
export function recordEvaluation(): void {
  if (!native()) return;
  if (countEvaluation(storage())) due = true;
}

/** Kutlama ekranı kapanınca çağrılır: sırası gelen reklamı gösterir, sonrakini önceden yükler */
export async function showAdIfDue(): Promise<void> {
  if (!due || !native()) return;
  due = false;
  if (!(await initAds())) return;
  if (!loaded) await prepare();
  if (!loaded) return;
  try {
    loaded = false;
    await AdMob.showInterstitial();
  } catch (e) {
    console.warn('[reklam] gösterilemedi:', (e as Error)?.message ?? e);
  } finally {
    void prepare();
  }
}
