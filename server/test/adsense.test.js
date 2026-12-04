import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appCsp } from '../security.js';
import { ADSENSE_SCRIPT } from '../adsense.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const head = (html) => html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
const TAG = '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2901668175171580"\n     crossorigin="anonymous"></script>';

test('AdSense betiği: verilen kodun aynısı', () => {
  assert.equal(ADSENSE_SCRIPT, TAG);
});

test('AdSense betiği uygulama sayfasının head kısmında; yönetim panelinde yok', () => {
  assert.ok(head(read('../../index.html')).includes(TAG), 'index.html head');
  assert.ok(!read('../../admin/index.html').includes('adsbygoogle'), 'admin/index.html');
});

test('CSP: AdSense betiği, reklam çerçeveleri, görselleri ve istekleri izinli; satır içi betik yine yasak', () => {
  const csp = appCsp();
  const dir = (name) => csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';
  assert.ok(dir('script-src').includes('https://pagead2.googlesyndication.com'));
  assert.doesNotMatch(dir('script-src'), /unsafe-inline|unsafe-eval/);
  for (const d of ['frame-src', 'img-src', 'connect-src']) {
    for (const h of ['https://*.googlesyndication.com', 'https://*.doubleclick.net', 'https://*.google.com']) assert.ok(dir(d).includes(h), `${d} ${h}`);
  }
});
