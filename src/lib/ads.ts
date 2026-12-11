/**
 * AdMob tam ekran (interstitial) reklam — YALNIZCA Android uygulamasında (Capacitor). Tarayıcıda ve web'de hiçbir şey
 * yapmaz. Her 3 değerlendirmede bir, kutlama ekranı kapandıktan sonra kapatılabilir bir reklam gösterilir
 * (Google Play: reklam doğal bir geçişte, işlem bittikten sonra çıkar; beklenmedik anda değil).
 *
 * Reklam birimi: VITE_ADMOB_INTERSTITIAL_ID (Cloudflare derleme değişkeni). Tanımlı değilse Google'ın TEST birimi
 * kullanılır (gerçek reklam ve gelir yok; geliştirme için güvenli). Reklam önceden yüklenir: sırası gelince beklemeden açılır.
 */
import { Capacitor } from '@capacitor/core';
import { AdMob, AdmobConsentStatus } from '@capacitor-community/admob';
import { countEvaluation } from './adCounter';

/** Google'ın herkese açık test reklam birimi (gerçek reklam göstermez) */
export const TEST_INTERSTITIAL_ID = 'ca-app-pub-3940256099942544/1033173712';
const AD_ID: string = (import.meta.env.VITE_ADMOB_INTERSTITIAL_ID as string | undefined)?.trim() || TEST_INTERSTITIAL_ID;
const TESTING = AD_ID === TEST_INTERSTITIAL_ID;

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
