/**
 * Google AdSense. Betik kullanıcı sayfalarının <head> kısmında: index.html (aynı etiket elle yazılı; test eşitliği denetler)
 * ve sunucuda üretilen hukuki sayfalar. Yönetim panelinde (admin/) yok.
 */
export const ADSENSE_SCRIPT =
  '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2901668175171580"\n' +
  '     crossorigin="anonymous"></script>';

/**
 * Google çerez onayı (Funding Choices / "Gizlilik ve mesajlar"). Satır içi kısmın CSP hash'i index.html'den hesaplanır;
 * hukuki sayfalar aynı CSP'yi kullandığından metin index.html'dekiyle birebir aynı olmalı (test denetler).
 */
export const FUNDING_CHOICES_SCRIPT = `<script async src="https://fundingchoicesmessages.google.com/i/pub-2901668175171580?ers=1"></script><script>(function() {function signalGooglefcPresent() {if (!window.frames['googlefcPresent']) {if (document.body) {const iframe = document.createElement('iframe'); iframe.style = 'width: 0; height: 0; border: none; z-index: -1000; left: -1000px; top: -1000px;'; iframe.style.display = 'none'; iframe.name = 'googlefcPresent'; document.body.appendChild(iframe);} else {setTimeout(signalGooglefcPresent, 0);}}}signalGooglefcPresent();})();</script>`;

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
