/**
 * Android uygulaması (Capacitor): AdMob tam ekran reklam için yerel kabuk. Uygulama canlı siteyi açar (CAP_SERVER_URL),
 * böylece site güncellemeleri uygulamaya yeni APK gerekmeden gelir; yerel tarafta yalnızca reklam, tarayıcıda Google
 * girişi ve uygulama bağlantısı (com.tuvaletimnerede.app://auth) vardır.
 *
 * Derleme: .github/workflows/android.yml (CAP_SERVER_URL ve APP_VERSION_CODE oradan gelir). Elle:
 *   CAP_SERVER_URL=https://tuvaletim-nerede.<hesap>.workers.dev APP_VERSION_CODE=2 npx cap sync android
 */
import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAP_SERVER_URL?.trim().replace(/\/+$/, '');
const versionCode = process.env.APP_VERSION_CODE?.trim() || '1';

const config: CapacitorConfig = {
  appId: 'com.tuvaletimnerede.app',
  appName: 'Tuvaletim Nerede?',
  webDir: 'dist',
  // ?twa=1&av=<sürüm kodu>: zorunlu güncelleme denetimi (src/lib/appVersion.ts) bu sürümü kullanır
  server: serverUrl ? { url: `${serverUrl}/?twa=1&av=${versionCode}`, androidScheme: 'https' } : { androidScheme: 'https' },
  android: { allowMixedContent: false },
  plugins: {
    SplashScreen: { launchShowDuration: 0 },
  },
};

export default config;
