import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAY_STORE_URL, launchVersion, needsUpdate, parseLaunchVersion, storeIntentUrl, stripLaunchParams } from './appVersion.ts';

test('başlangıç adresindeki sürüm: yalnızca pozitif tam sayı', () => {
  assert.equal(parseLaunchVersion('?twa=1&av=3'), 3);
  assert.equal(parseLaunchVersion('?av=12'), 12);
  for (const s of ['', '?twa=1', '?av=', '?av=0', '?av=-1', '?av=1.5', '?av=abc', '?av=01', '?av=99999999999']) assert.equal(parseLaunchVersion(s), null, s);
});

test('adres temizliği: twa/av çıkar, diğer parametreler ve hash kalır', () => {
  assert.equal(stripLaunchParams('https://x.dev/?twa=1&av=3'), '/');
  assert.equal(stripLaunchParams('https://x.dev/?twa=1&av=3&auth=google#a'), '/?auth=google#a');
  assert.equal(stripLaunchParams('https://x.dev/?auth=google'), null);
});

test('güncelleme gerekir mi: yalnızca bilinen sürüm en düşükten küçükse', () => {
  assert.equal(needsUpdate(1, 2), true);
  assert.equal(needsUpdate(2, 2), false);
  assert.equal(needsUpdate(3, 2), false);
  assert.equal(needsUpdate(null, 99), false, 'tarayıcıdan girenler engellenmez');
  for (const bad of [undefined, null, '5', 2.5, NaN]) assert.equal(needsUpdate(1, bad), false, String(bad));
});

test('Play Store adresi: paket adı ve web yedeği', () => {
  assert.equal(PLAY_STORE_URL, 'https://play.google.com/store/apps/details?id=com.tuvaletimnerede.app');
  const intent = storeIntentUrl();
  assert.match(intent, /^intent:\/\/details\?id=com\.tuvaletimnerede\.app#Intent;scheme=market;package=com\.android\.vending;/);
  assert.ok(intent.includes(`S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`));
});

function fakeWindow(href: string) {
  const store = new Map<string, string>();
  const win = {
    location: new URL(href),
    sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    history: {
      state: null,
      replaceState(_s: unknown, _t: string, url: string) {
        win.location = new URL(url, win.location.href);
      },
    },
  };
  return win as unknown as Window & { location: URL };
}

test('açılış: sürüm oturuma yazılır, adres temizlenir; sonraki yenilemede oturumdan okunur', () => {
  const win = fakeWindow('https://x.dev/?twa=1&av=4');
  assert.equal(launchVersion(win), 4);
  assert.equal(win.location.search, '');
  assert.equal(launchVersion(win), 4, 'uygulama içi yenileme');
  assert.equal(launchVersion(fakeWindow('https://x.dev/')), null, 'normal tarayıcı sekmesi');
});
