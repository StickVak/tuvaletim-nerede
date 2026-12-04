import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { appCsp, inlineScriptHashes } from '../security.js';
import { ADSENSE_SCRIPT, FUNDING_CHOICES_SCRIPT } from '../adsense.js';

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

const FC = `<script async src="https://fundingchoicesmessages.google.com/i/pub-2901668175171580?ers=1"></script><script>(function() {function signalGooglefcPresent() {if (!window.frames['googlefcPresent']) {if (document.body) {const iframe = document.createElement('iframe'); iframe.style = 'width: 0; height: 0; border: none; z-index: -1000; left: -1000px; top: -1000px;'; iframe.style.display = 'none'; iframe.name = 'googlefcPresent'; document.body.appendChild(iframe);} else {setTimeout(signalGooglefcPresent, 0);}}}signalGooglefcPresent();})();</script>`;

test('Google çerez onayı (Funding Choices): verilen kodun aynısı, uygulama sayfasının head kısmında; yönetim panelinde yok', () => {
  assert.equal(FUNDING_CHOICES_SCRIPT, FC);
  assert.ok(head(read('../../index.html')).includes(FC), 'index.html head');
  assert.ok(!read('../../admin/index.html').includes('fundingchoices'), 'admin/index.html');
});

test('CSP: onay betiğinin satır içi kısmı index.html hash listesinde (hukuki sayfalar aynı listeyi kullanır)', () => {
  const inline = FC.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hash = `'sha256-${createHash('sha256').update(inline, 'utf8').digest('base64')}'`;
  assert.ok(inlineScriptHashes(read('../../index.html')).includes(hash));
  const csp = appCsp();
  assert.ok(csp.split('; ').find((d) => d.startsWith('script-src ')).includes('https://*.google.com'), 'fundingchoicesmessages.google.com');
});
