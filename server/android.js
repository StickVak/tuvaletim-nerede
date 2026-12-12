/**
 * Android uygulaması (Google Play, Trusted Web Activity).
 *
 * - /.well-known/assetlinks.json: Android'e bu sitenin com.tuvaletimnerede.app uygulamasına ait olduğunu kanıtlar;
 *   böylece uygulama adres çubuğu olmadan tam ekran açılır. İmza parmak izleri ANDROID_CERT_FINGERPRINTS ortam
 *   değişkeninden okunur (Play Console → Test ve yayınla → Uygulama bütünlüğü → Uygulama imzalama: SHA-256; virgülle
 *   birden çok).
 * - Zorunlu güncelleme: uygulama siteyi kendi sürüm numarasıyla açar (/?twa=1&av=<versionCode>). Yönetici panelden
 *   "en düşük sürüm"ü yükseltince daha eski sürümler uygulamaya giremez, Play Store'a yönlendirilir
 *   (src/lib/appVersion.ts, src/components/UpdateGate.tsx).
 */
import { asyncRouter } from './async.js';

export const ANDROID_PACKAGE = 'com.tuvaletimnerede.app';
export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
export const MIN_VERSION_KEY = 'android_min_version';
export const MAX_VERSION = 2_100_000_000; // Android versionCode üst sınırı
/** AdMob geçiş reklamı birimi: ca-app-pub-<16 hane>/<10 hane> */
export const ADMOB_UNIT_RE = /^ca-app-pub-\d{16}\/\d{10}$/;

/** Ortam değişkeninden reklam birimi (Cloudflare → Variables: ADMOB_INTERSTITIAL_ID ya da VITE_ADMOB_INTERSTITIAL_ID) */
export function admobUnitFrom(env, log = console) {
  const raw = String(env.ADMOB_INTERSTITIAL_ID ?? env.VITE_ADMOB_INTERSTITIAL_ID ?? '').trim();
  if (!raw) return null;
  if (ADMOB_UNIT_RE.test(raw)) return raw;
  log.warn?.(`[admob] geçersiz reklam birimi yok sayıldı (beklenen ca-app-pub-…/…): ${raw.slice(0, 40)}`);
  return null;
}

/** SHA-256 sertifika parmak izi: 32 bayt, iki nokta üst üste ile ayrılmış büyük harfli onaltılık */
export const FINGERPRINT_RE = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/** "aa:bb:…, CC:DD:…" → geçerli parmak izleri (büyük harf); geçersizler atlanır ve uyarı verilir */
export function parseFingerprints(raw, log = console) {
  const out = [];
  for (const part of String(raw ?? '').split(/[\s,]+/).filter(Boolean)) {
    const fp = part.toUpperCase();
    if (FINGERPRINT_RE.test(fp)) out.push(fp);
    else log.warn?.(`[android] geçersiz SHA-256 parmak izi yok sayıldı: ${part.slice(0, 20)}…`);
  }
  return [...new Set(out)];
}

export function assetLinks(fingerprints) {
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: fingerprints },
    },
  ];
}

/** Kayıtlı en düşük sürüm (yoksa 1: hiçbir sürüm engellenmez) */
export async function getMinVersion(db) {
  const row = await db.get('SELECT value FROM settings WHERE key = ?', [MIN_VERSION_KEY]);
  const n = Number(row?.value);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/**
 * app-ads.txt (AdMob uygulama incelemesi / yetkili satıcı doğrulaması): yayıncı kimliği reklam biriminden
 * (ca-app-pub-<16 hane>/…) çıkarılır; Play Store'daki geliştirici web sitesinin kökünde durmalıdır.
 */
export function appAdsTxt(admobInterstitialId) {
  const m = /^ca-app-pub-(\d{16})\//.exec(admobInterstitialId ?? '');
  return m ? `google.com, pub-${m[1]}, DIRECT, f08c47fec0942fa0\n` : null;
}

/** Herkese açık uçlar: assetlinks.json, app-ads.txt ve /api/app/version */
export function androidRoutes(db, { fingerprints = [], admobInterstitialId = null } = {}) {
  const r = asyncRouter();
  r.get('/.well-known/assetlinks.json', (_req, res) => {
    if (!fingerprints.length) return res.status(404).json({ error: 'ANDROID_CERT_FINGERPRINTS tanımlı değil.' });
    res.set('Cache-Control', 'public, max-age=3600').json(assetLinks(fingerprints));
  });
  r.get('/app-ads.txt', (_req, res) => {
    const txt = appAdsTxt(admobInterstitialId);
    if (!txt) return res.status(404).type('text/plain').send('ADMOB_INTERSTITIAL_ID tanimli degil.\n');
    res.set('Cache-Control', 'public, max-age=3600').type('text/plain').send(txt);
  });
  r.get('/api/app/version', async (_req, res) => {
    // admobInterstitialId: uygulama reklam birimini buradan alır (null → test birimi); site yeniden derlenmeden değişir
    res.set('Cache-Control', 'no-store').json({
      android: { minVersion: await getMinVersion(db), package: ANDROID_PACKAGE, storeUrl: PLAY_STORE_URL, admobInterstitialId },
    });
  });
  return r;
}

/** Yönetim uçları (adminRoutes içinde): GET/PUT /app-version */
export function androidAdminRoutes(r, db) {
  r.get('/app-version', async (_req, res) => {
    const row = await db.get('SELECT updated_at FROM settings WHERE key = ?', [MIN_VERSION_KEY]);
    res.json({ minVersion: await getMinVersion(db), updatedAt: row?.updated_at ?? null, package: ANDROID_PACKAGE, storeUrl: PLAY_STORE_URL });
  });
  r.put('/app-version', async (req, res) => {
    const v = req.body?.minVersion;
    if (!Number.isInteger(v) || v < 1 || v > MAX_VERSION) return res.status(400).json({ error: 'En düşük sürüm 1 ya da daha büyük bir tam sayı olmalı.' });
    const now = new Date().toISOString();
    await db.run(
      'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      [MIN_VERSION_KEY, String(v), now],
    );
    res.json({ minVersion: v, updatedAt: now, package: ANDROID_PACKAGE, storeUrl: PLAY_STORE_URL });
  });
}
