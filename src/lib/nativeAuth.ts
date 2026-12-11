/**
 * Android uygulamasında (Capacitor) "Google ile Giriş": Google uygulama içi WebView'de girişi engellediği için akış
 * telefonun tarayıcısında açılır; dönüşte oturum uygulamaya tek kullanımlık belge + verifier ile geçer
 * (sunucu: server/appAuth.js). Tarayıcıda / web'de normal yönlendirme kullanılır.
 */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';

export const APP_SCHEME = 'com.tuvaletimnerede.app';
const VERIFIER_KEY = 'tn.appAuth.verifier';

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Google girişini başlatır: web'de sayfa yönlendirmesi, uygulamada telefonun tarayıcısı (Custom Tab) */
export async function startGoogleLogin(terms: boolean): Promise<void> {
  const path = `/api/auth/google?terms=${terms ? 1 : 0}`;
  if (!isNativeApp()) {
    window.location.assign(path);
    return;
  }
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  // Tarayıcıdayken uygulama arka planda kapatılabilir: verifier kalıcı depoda (dönüşte silinir)
  localStorage.setItem(VERIFIER_KEY, verifier);
  await Browser.open({ url: `${window.location.origin}${path}&app=1&cc=${challenge}` });
}

/**
 * Uygulamaya dönüş (com.tuvaletimnerede.app://auth?h=… ya da ?error=…): tarayıcıyı kapatır, belgeyi bozdurur ve
 * sayfayı oturum açık yeniden yükler (giriş bildirimi lib/authReturn.ts ile gösterilir). Temizleme işlevi döner.
 */
export function listenForAppAuth(): () => void {
  if (!isNativeApp()) return () => undefined;
  const handle = App.addListener('appUrlOpen', async ({ url }) => {
    if (!url.startsWith(`${APP_SCHEME}://auth`)) return;
    await Browser.close().catch(() => undefined);
    const params = new URL(url).searchParams;
    const verifier = localStorage.getItem(VERIFIER_KEY);
    localStorage.removeItem(VERIFIER_KEY);
    const error = params.get('error');
    if (error || !params.get('h') || !verifier) {
      window.location.replace(`/?auth_error=${encodeURIComponent(error ?? 'state')}`);
      return;
    }
    try {
      const res = await fetch('/api/auth/google/app-exchange', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ h: params.get('h'), verifier }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { created } = (await res.json()) as { created?: boolean };
      window.location.replace(`/?auth=google${created ? '&new=1' : ''}`);
    } catch {
      window.location.replace('/?auth_error=state');
    }
  });
  return () => void handle.then((h) => h.remove());
}
