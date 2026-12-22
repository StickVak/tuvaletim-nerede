import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appCsp } from '../security.js';
import { ADS_ENABLED, ADSENSE_CLIENT, ADSENSE_META, ADSENSE_SLOTS } from '../adsense.js';
import { startServer } from './helpers.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const head = (html) => html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
const dir = (csp, name) => csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

test('yayıncı kimliği ca-pub-<16 hane>; reklam birimleri boş ya da 10 hane', () => {
  assert.equal(ADS_ENABLED, /^ca-pub-\d{16}$/.test(ADSENSE_CLIENT));
  for (const [k, v] of Object.entries(ADSENSE_SLOTS)) assert.match(v, /^(\d{10})?$/, k);
});

test('statik sayfalarda reklam betiği yok (betikler yalnızca web istemcisinde, görünürken yüklenir)', () => {
  for (const p of ['../../index.html', '../../admin/index.html']) {
    const h = read(p);
    assert.ok(!h.includes('adsbygoogle') && !h.includes('fundingchoices'), p);
  }
});

test('web reklamları Android uygulamasında kapalı (AdSense WebView yasağı)', () => {
  const src = read('../../src/lib/webAds.ts');
  assert.match(src, /isNativePlatform|isNativeApp/);
});

test('index.html hesap meta etiketi vite eklentisiyle eklenir', () => {
  assert.match(read('../../vite.config.ts'), /ADSENSE_META/);
});

test('CSP reklam adreslerine yalnızca reklam açıkken izin verir; satır içi betik yine yasak', () => {
  const csp = appCsp();
  assert.doesNotMatch(dir(csp, 'script-src'), /unsafe-inline|unsafe-eval/);
  for (const d of ['script-src', 'frame-src', 'img-src', 'connect-src']) {
    assert.equal(dir(csp, d).includes('googlesyndication.com'), ADS_ENABLED, d);
  }
  if (!ADS_ENABLED) assert.ok(csp.includes("frame-src 'none'"));
});

test('hukuki sayfalar: meta etiket ve reklam metni anahtarla birlikte; reklam betiği yok', async () => {
  const srv = await startServer();
  try {
    const html = await (await fetch(srv.url + '/gizlilik-politikasi')).text();
    assert.equal(head(html).includes(ADSENSE_META), ADS_ENABLED);
    assert.ok(!html.includes('adsbygoogle.js'), 'hukuki sayfada reklam betiği yok');
    assert.equal(html.includes('Google AdSense'), ADS_ENABLED);
    assert.equal(html.includes('Reklam çerezleri'), ADS_ENABLED);
    if (!ADS_ENABLED) assert.match(html, /Web sitesinde reklam, analiz ya da izleme aracı kullanılmaz/);
    assert.match(html, /Google AdMob/, 'Android uygulamasındaki reklam her durumda açıklanır');
  } finally {
    srv.close();
  }
});
