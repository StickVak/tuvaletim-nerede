/**
 * Google AdSense — yalnızca WEB sitesinde (Android uygulamasında AdMob; AdSense WebView'de yasak).
 *
 * - Yayıncı kimliği foxycoding.com hesabınındır (alt alan adları için ayrıca ads.txt gerekmez; foxycoding.com/ads.txt).
 * - Reklam birimleri AdSense → Reklamlar → Reklam birimine göre → Görüntülü reklam: "Tuvaletim teşekkür" ve
 *   "Tuvaletim liste". 10 haneli numaraları aşağıya yazın; boşken o alan hiçbir şey çizmez.
 * - index.html'de STATİK reklam betiği yok: betikler ilk reklam alanı görünürken ya da açılıştan ~2,5 sn sonra
 *   (çerez onayı / reklam engelleyici mesajı) src/lib/webAds.ts tarafından yüklenir. Satır içi betik yok (CSP hash gerekmez).
 * - Sitenin AdSense'e bağlı olduğunu gösteren meta etiket index.html'e vite eklentisiyle, hukuki sayfalara AD_HEAD_TAGS ile girer.
 * Yönetim panelinde (admin/) reklam hiç yok.
 */
export const ADSENSE_CLIENT = 'ca-pub-2901668175171580';

/** Reklam birimi numaraları (10 hane). Boş = o alan gösterilmez. */
export const ADSENSE_SLOTS = { thanks: '3255473744', list: '4741468312' };

export const ADS_ENABLED = /^ca-pub-\d{16}$/.test(ADSENSE_CLIENT);

export const ADSENSE_SCRIPT_URL = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
export const FUNDING_CHOICES_URL = `https://fundingchoicesmessages.google.com/i/${ADSENSE_CLIENT.replace('ca-', '')}?ers=1`;

export const ADSENSE_META = `<meta name="google-adsense-account" content="${ADSENSE_CLIENT}" />`;

/** CSP: AdSense betiği ek betikler, reklam çerçeveleri (iframe), görseller ve ölçüm istekleri için bu adresleri kullanır */
const ALL_ADSENSE_HOSTS = [
  'https://pagead2.googlesyndication.com',
  'https://*.googlesyndication.com',
  'https://*.doubleclick.net',
  'https://*.googleadservices.com',
  'https://*.google.com',
  'https://*.google.com.tr',
  'https://*.gstatic.com',
  'https://*.adtrafficquality.google',
];

/** CSP'ye eklenecek reklam adresleri (reklam kapalıyken boş) */
export const ADSENSE_HOSTS = ADS_ENABLED ? ALL_ADSENSE_HOSTS : [];

/** Hukuki sayfaların <head> kısmına eklenecek etiketler (yalnızca hesap meta etiketi; reklam betiği yok) */
export const AD_HEAD_TAGS = ADS_ENABLED ? `${ADSENSE_META}\n` : '';
