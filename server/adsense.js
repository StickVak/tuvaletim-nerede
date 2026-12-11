/**
 * Google AdSense. ŞU AN KAPALI (ADS_ENABLED = false): hiçbir sayfada reklam betiği yok, CSP reklam adreslerine izin vermez,
 * Gizlilik Politikası reklamdan söz etmez.
 *
 * Yeniden açmak için: ADS_ENABLED = true yapın ve ADSENSE_SCRIPT ile FUNDING_CHOICES_SCRIPT'i index.html'in <head>
 * kısmına (birebir aynı metinle) geri ekleyin. Hukuki sayfalar ve CSP kendiliğinden uyar; server/test/adsense.test.js
 * index.html ile bu anahtarın uyuştuğunu denetler. Yönetim panelinde (admin/) reklam hiç yok.
 */
export const ADS_ENABLED = false;

export const ADSENSE_SCRIPT =
  '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2901668175171580"\n' +
  '     crossorigin="anonymous"></script>';

/**
 * Google çerez onayı (Funding Choices / "Gizlilik ve mesajlar"). Satır içi kısmın CSP hash'i index.html'den hesaplanır;
 * hukuki sayfalar aynı CSP'yi kullandığından metin index.html'dekiyle birebir aynı olmalı (test denetler).
 */
export const FUNDING_CHOICES_SCRIPT = `<script async src="https://fundingchoicesmessages.google.com/i/pub-2901668175171580?ers=1"></script><script>(function() {function signalGooglefcPresent() {if (!window.frames['googlefcPresent']) {if (document.body) {const iframe = document.createElement('iframe'); iframe.style = 'width: 0; height: 0; border: none; z-index: -1000; left: -1000px; top: -1000px;'; iframe.style.display = 'none'; iframe.name = 'googlefcPresent'; document.body.appendChild(iframe);} else {setTimeout(signalGooglefcPresent, 0);}}}signalGooglefcPresent();})();</script>`;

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

/** Hukuki sayfaların <head> kısmına eklenecek etiketler (reklam kapalıyken boş) */
export const AD_HEAD_TAGS = ADS_ENABLED ? `${ADSENSE_SCRIPT}\n${FUNDING_CHOICES_SCRIPT}\n` : '';
