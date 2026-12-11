import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { appCsp, inlineScriptHashes } from '../security.js';
import { ADS_ENABLED, ADSENSE_SCRIPT, FUNDING_CHOICES_SCRIPT } from '../adsense.js';
import { startServer } from './helpers.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const head = (html) => html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
const TAG = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2901668175171580"\n     crossorigin="anonymous"></script>';
const FC = `<script async src="https://fundingchoicesmessages.google.com/i/pub-2901668175171580?ers=1"></script><script>(function() {function signalGooglefcPresent() {if (!window.frames['googlefcPresent']) {if (document.body) {const iframe = document.createElement('iframe'); iframe.style = 'width: 0; height: 0; border: none; z-index: -1000; left: -1000px; top: -1000px;'; iframe.style.display = 'none'; iframe.name = 'googlefcPresent'; document.body.appendChild(iframe);} else {setTimeout(signalGooglefcPresent, 0);}}}signalGooglefcPresent();})();</script>`;
const dir = (csp, name) => csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

test('AdSense ve çerez onayı etiketleri: verilen kodun aynısı (yeniden açıldığında kullanılacak)', () => {
  assert.equal(ADSENSE_SCRIPT, TAG);
  assert.equal(FUNDING_CHOICES_SCRIPT, FC);
});

test('yönetim panelinde reklam hiç yok', () => {
  const admin = read('../../admin/index.html');
  assert.ok(!admin.includes('adsbygoogle') && !admin.includes('fundingchoices'));
});

test('index.html ADS_ENABLED anahtarıyla uyuşur', () => {
  const h = head(read('../../index.html'));
  assert.equal(h.includes(TAG), ADS_ENABLED, 'AdSense betiği');
  assert.equal(h.includes(FC), ADS_ENABLED, 'çerez onayı');
  if (!ADS_ENABLED) assert.ok(!h.includes('googlesyndication') && !h.includes('fundingchoices'), 'reklam kapalıyken hiçbir reklam betiği yok');
});

test('CSP reklam adreslerine yalnızca reklam açıkken izin verir; satır içi betik yine yasak', () => {
  const csp = appCsp();
  assert.doesNotMatch(dir(csp, 'script-src'), /unsafe-inline|unsafe-eval/);
  for (const d of ['script-src', 'frame-src', 'img-src', 'connect-src']) {
    assert.equal(dir(csp, d).includes('googlesyndication.com'), ADS_ENABLED, d);
  }
  if (!ADS_ENABLED) assert.ok(csp.includes("frame-src 'none'"));
  if (ADS_ENABLED) {
    const inline = FC.match(/<script>([\s\S]*?)<\/script>/)[1];
    const hash = `'sha256-${createHash('sha256').update(inline, 'utf8').digest('base64')}'`;
    assert.ok(inlineScriptHashes(read('../../index.html')).includes(hash), 'onay betiğinin hash\'i index.html listesinde');
  }
});

test('hukuki sayfalar: reklam betikleri ve reklam metni anahtarla birlikte açılır/kapanır', async () => {
  const srv = await startServer();
  try {
    const html = await (await fetch(srv.url + '/gizlilik-politikasi')).text();
    assert.equal(head(html).includes('adsbygoogle'), ADS_ENABLED);
    assert.equal(html.includes('Google AdSense'), ADS_ENABLED);
    assert.equal(html.includes('Reklam çerezleri'), ADS_ENABLED);
    if (!ADS_ENABLED) assert.match(html, /Web sitesinde reklam, analiz ya da izleme aracı kullanılmaz/);
    assert.match(html, /Google AdMob/, 'Android uygulamasındaki reklam her durumda açıklanır');
  } finally {
    srv.close();
  }
});
