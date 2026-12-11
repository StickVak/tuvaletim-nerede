import { useEffect, useState } from 'react';
import { ExternalLink, ShieldAlert, Smartphone } from 'lucide-react';
import { api } from './api';
import { PageHeader, inputCls, relTime } from './ui';

interface AppVersion {
  minVersion: number;
  updatedAt: string | null;
  package: string;
  storeUrl: string;
}

/**
 * Android uygulamasının zorunlu en düşük sürümü. Bu sayıdan küçük sürümler açılışta güncelleme ekranına düşer ve
 * Play Store'a yönlendirilir (server/android.js, src/components/UpdateGate.tsx).
 */
export default function AppVersionPage({ act }: { act: (fn: () => Promise<unknown>, success: string) => Promise<boolean> }) {
  const [data, setData] = useState<AppVersion | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api<AppVersion>('/admin/app-version')
      .then((d) => {
        setData(d);
        setValue(String(d.minVersion));
        setError(null);
      })
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    void load();
  }, []);

  const next = Number(value);
  const valid = /^[1-9]\d{0,9}$/.test(value.trim()) && next <= 2_100_000_000;
  const changed = valid && data !== null && next !== data.minVersion;

  const save = async () => {
    if (!valid) return;
    await act(() => api('/admin/app-version', { method: 'PUT', body: { minVersion: next } }), `En düşük sürüm ${next} olarak kaydedildi.`);
    await load();
  };

  return (
    <>
      <PageHeader title="Android uygulaması" subtitle="Google Play sürümü ve zorunlu güncelleme" />
      {error && <p role="alert" className="mb-4 rounded-2xl bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-600">{error}</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-line">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand/20">
              <ShieldAlert size={19} />
            </span>
            <div>
              <h2 className="font-extrabold">Zorunlu en düşük sürüm</h2>
              <p className="text-xs text-ink-muted">
                Şu an: <b>{data?.minVersion ?? '…'}</b>
                {data?.updatedAt && ` · ${relTime(data.updatedAt)} değiştirildi`}
              </p>
            </div>
          </div>
          <p className="mt-4 text-sm text-ink-soft">
            Uygulamanın sürüm kodu (versionCode) bu sayıdan <b>küçükse</b> kullanıcı uygulamaya giremez; “Güncelle” düğmesiyle
            Play Store'a yönlendirilir. Tarayıcıdan girenler etkilenmez.
          </p>
          <label className="mt-4 block text-sm font-bold" htmlFor="min-version">
            En düşük sürüm kodu
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id="min-version"
              inputMode="numeric"
              value={value}
              onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, ''))}
              className={inputCls}
              aria-invalid={!valid}
            />
            <button
              type="button"
              disabled={!changed}
              onClick={() => void save()}
              className="shrink-0 rounded-xl bg-brand px-5 text-sm font-extrabold text-onbrand disabled:opacity-40"
            >
              Kaydet
            </button>
          </div>
          {!valid && value !== '' && <p className="mt-1.5 text-xs font-semibold text-red-600">1 ya da daha büyük bir tam sayı girin.</p>}
          <p className="mt-3 rounded-2xl bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-700">
            Yalnızca yeni sürüm Play Store'da <b>yayına girdikten sonra</b> yükseltin; yoksa kimse uygulamayı açamaz.
          </p>
        </section>

        <section className="rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-line">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-card">
              <Smartphone size={19} />
            </span>
            <h2 className="font-extrabold">Yeni sürüm yayınlarken</h2>
          </div>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-ink-soft">
            <li>Paketlerken sürüm kodunu (versionCode) bir artırın.</li>
            <li>
              Başlangıç adresinin sonundaki sayıyı aynı yapın: <code className="rounded bg-card px-1">/?twa=1&amp;av=&lt;sürüm kodu&gt;</code>
            </li>
            <li>Play Console'da yayınlayın ve onaylanmasını bekleyin.</li>
            <li>Eski sürümlerin kapanması gerekiyorsa buradaki sayıyı yeni sürüm koduna yükseltin.</li>
          </ol>
          <p className="mt-4 text-xs text-ink-muted">
            Not: Uygulamanın içeriği (harita, ekranlar) siteden gelir ve her dağıtımda kendiliğinden güncellenir. Play
            güncellemesi yalnızca uygulamanın kabuğu (ad, simge, ayarlar) değiştiğinde gerekir.
          </p>
          {data && (
            <a href={data.storeUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold underline">
              <ExternalLink size={14} /> {data.package}
            </a>
          )}
        </section>
      </div>
    </>
  );
}
