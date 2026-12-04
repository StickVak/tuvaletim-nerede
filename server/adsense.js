/**
 * Google AdSense. Betik kullanıcı sayfalarının <head> kısmında: index.html (aynı etiket elle yazılı; test eşitliği denetler)
 * ve sunucuda üretilen hukuki sayfalar. Yönetim panelinde (admin/) yok.
 */
export const ADSENSE_SCRIPT =
  '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2901668175171580"\n' +
  '     crossorigin="anonymous"></script>';

/** CSP: AdSense betiği ek betikler, reklam çerçeveleri (iframe), görseller ve ölçüm istekleri için bu adresleri kullanır */
export const ADSENSE_HOSTS = [
  'https://pagead2.googlesyndication.com',
  'https://*.googlesyndication.com',
  'https://*.doubleclick.net',
  'https://*.googleadservices.com',
  'https://*.google.com',
  'https://*.google.com.tr',
  'https://*.gstatic.com',
  'https://*.adtrafficquality.google',
];
