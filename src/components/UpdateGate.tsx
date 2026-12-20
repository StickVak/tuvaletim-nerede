import { useEffect, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import Logo from './Logo';
import { PLAY_STORE_URL, launchVersion, needsUpdate, storeIntentUrl } from '../lib/appVersion';
import { t } from '../lib/i18n';

type GateState = 'ok' | 'checking' | 'update';
const CHECK_TIMEOUT_MS = 5000;

/** Sunucudaki en düşük sürüme göre güncelleme gerekiyor mu; ağ hatasında null (uygulama engellenmez) */
async function check(installed: number): Promise<boolean | null> {
  try {
    const res = await fetch('/api/app/version', { cache: 'no-store', signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = (await res.json()) as { android?: { minVersion?: unknown } };
    return needsUpdate(installed, data.android?.minVersion);
  } catch {
    return null;
  }
}

/**
 * Android uygulaması (Play Store) eski sürümdeyse uygulamanın yerine güncelleme ekranını gösterir; güncellenmeden
 * uygulama (giriş dahil) açılmaz. Tarayıcıdan girenler ve çevrimdışı açılışlar etkilenmez. Uygulama arka plandayken
 * en düşük sürüm yükseltilirse öne gelince de denetlenir. Ayrıntı: lib/appVersion.ts, server/android.js.
 */
export default function UpdateGate({ children }: { children: ReactNode }) {
  const [installed] = useState(() => launchVersion());
  const [state, setState] = useState<GateState>(installed === null ? 'ok' : 'checking');

  useEffect(() => {
    if (installed === null) return;
    let alive = true;
    const run = () =>
      void check(installed).then((update) => {
        if (!alive) return;
        if (update) setState('update');
        else setState((s) => (s === 'checking' ? 'ok' : s));
      });
    run();
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [installed]);

  if (state === 'checking') {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-surface" aria-busy="true" aria-label={t('Yükleniyor')}>
        <Logo size={72} />
      </div>
    );
  }
  if (state === 'update') return <UpdateRequired />;
  return <>{children}</>;
}

function UpdateRequired() {
  return (
    <main
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="update-title"
      className="flex min-h-[100dvh] flex-col items-center justify-center bg-surface px-6 text-center text-ink"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <Logo size={88} />
      <h1 id="update-title" className="mt-6 text-2xl font-extrabold tracking-tight">
        {t('Güncelleme gerekli')}
      </h1>
      <p className="mt-2 max-w-xs text-sm text-ink-soft">
        {t('Tuvaletim Nerede?\'nin yeni bir sürümü var. Uygulamayı kullanmaya devam etmek için lütfen Google Play\'den güncelleyin.')}
      </p>
      <a
        href={storeIntentUrl()}
        className="mt-8 flex w-full max-w-xs items-center justify-center gap-2 rounded-2xl bg-brand py-4 text-base font-extrabold text-onbrand shadow-sm active:scale-[0.98]"
      >
        <Download size={20} /> {t('Güncelle')}
      </a>
      <a href={PLAY_STORE_URL} className="mt-4 text-xs font-semibold text-ink-muted underline">
        {t('Play Store sayfasını aç')}
      </a>
    </main>
  );
}
