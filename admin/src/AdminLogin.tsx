import { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Eye, EyeOff, KeyRound, Loader2, LogIn, ShieldCheck, Smartphone } from 'lucide-react';
import QRCode from 'qrcode';
import { auth, type Session, type SetupStart } from './api';
import CodeInput from '../../src/components/CodeInput';
import Logo from './Logo';

type Mode = 'loading' | 'code' | 'setup-key' | 'setup-scan';

/**
 * Panel girişi: Google Authenticator'daki 6 haneli kod. İlk kez (ya da telefon kaybolunca) yönetici anahtarıyla
 * kurulum: QR kodu Authenticator'a okutulur, ilk kod girilince kaydedilir.
 * notice: oturum neden kapandı (10 dk işlemsizlik / sekme kapandı)
 */
export default function AdminLogin({ onLogin, notice }: { onLogin: (s: Session) => void; notice?: string | null }) {
  const [mode, setMode] = useState<Mode>('loading');
  const [code, setCode] = useState('');
  const [key, setKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [setup, setSetup] = useState<SetupStart | null>(null);
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    auth.status().then(
      (s) => setMode(s.configured ? 'code' : 'setup-key'),
      (e: Error) => {
        setError(e.message);
        setMode('code');
      },
    );
  }, []);

  useEffect(() => {
    if (!setup) return;
    QRCode.toDataURL(setup.otpauth, { margin: 1, width: 440, color: { dark: '#1A1A1A', light: '#FFFFFF' } }).then(setQr, () => setQr(''));
  }, [setup]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  // 6 hane girilince kendiliğinden gönderilir
  useEffect(() => {
    if (code.length !== 6 || busy) return;
    if (mode === 'code') void run(async () => onLogin(await auth.login(code)));
    else if (mode === 'setup-scan' && setup) void run(async () => onLogin(await auth.setupConfirm(setup.token, code)));
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  const startSetup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!key.trim()) return setError('Yönetici anahtarını girin.');
    void run(async () => {
      setSetup(await auth.setupStart(key.trim()));
      setKey('');
      setCode('');
      setMode('setup-scan');
    });
  };

  const header = (
    <div className="flex items-center gap-3">
      <Logo size={48} />
      <div>
        <h1 className="text-xl font-extrabold leading-tight">Yönetim Paneli</h1>
        <p className="text-xs font-medium text-ink-muted">Tuvaletim Nerede?</p>
      </div>
    </div>
  );
  const errorBox = error && <p role="alert" className="mt-3 rounded-xl bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-600">{error}</p>;

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-card p-4">
      <div className="w-full max-w-sm animate-slide-up rounded-[32px] bg-surface p-7 shadow-float ring-1 ring-line">
        {header}
        {notice && mode === 'code' && <p className="mt-5 rounded-xl bg-brand/20 px-3 py-2 text-sm font-semibold text-ink">{notice}</p>}

        {mode === 'loading' && (
          <div className="flex justify-center py-10">
            <Loader2 className="animate-spin text-ink-muted" />
          </div>
        )}

        {mode === 'code' && (
          <div className="mt-7">
            <p className="flex items-center gap-2 text-sm font-bold">
              <Smartphone size={17} /> Google Authenticator kodu
            </p>
            <p className="mb-4 mt-1 text-xs text-ink-muted">Uygulamada "Tuvaletim Nerede" altındaki 6 haneli kodu girin.</p>
            <CodeInput value={code} onChange={setCode} disabled={busy} />
            {errorBox}
            <button
              type="button"
              disabled={busy || code.length !== 6}
              onClick={() => void run(async () => onLogin(await auth.login(code)))}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-3.5 font-extrabold text-onbrand hover:bg-brand-dark disabled:opacity-60"
            >
              {busy ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />} Giriş yap
            </button>
            <button type="button" onClick={() => { setError(''); setMode('setup-key'); }} className="mt-4 w-full text-center text-xs font-semibold text-ink-muted underline">
              Telefonumu kaybettim / Authenticator'ı yeniden kur
            </button>
          </div>
        )}

        {mode === 'setup-key' && (
          <form onSubmit={startSetup} className="mt-7">
            <p className="text-sm font-bold">Google Authenticator kurulumu</p>
            <p className="mt-1 text-xs text-ink-muted">
              Bir kez yapılır. Doğrulamak için sunucudaki <code className="font-mono">ADMIN_SECRET_KEY</code> değerini girin; sonra bu
              anahtara bir daha gerek kalmaz.
            </p>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-sm font-bold">Yönetici anahtarı</span>
              <span className="flex items-center gap-2 rounded-2xl border-2 border-transparent bg-card px-3.5 focus-within:border-brand-dark focus-within:bg-surface">
                <KeyRound size={17} className="text-ink-muted" />
                <input
                  type={showKey ? 'text' : 'password'}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  autoComplete="off"
                  autoFocus
                  aria-label="Yönetici anahtarı"
                  className="w-full bg-transparent py-3 font-mono text-[15px] outline-none"
                />
                <button type="button" onClick={() => setShowKey((v) => !v)} className="text-ink-muted" aria-label={showKey ? 'Anahtarı gizle' : 'Anahtarı göster'}>
                  {showKey ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </label>
            {errorBox}
            <button type="submit" disabled={busy} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-3.5 font-extrabold text-onbrand hover:bg-brand-dark disabled:opacity-60">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <ShieldCheck size={18} />} Devam
            </button>
            <button type="button" onClick={() => { setError(''); setMode('code'); }} className="mt-4 flex w-full items-center justify-center gap-1 text-xs font-semibold text-ink-muted">
              <ArrowLeft size={13} /> Kod ile girişe dön
            </button>
          </form>
        )}

        {mode === 'setup-scan' && setup && (
          <div className="mt-6">
            <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-soft">
              <li>Telefonda <b>Google Authenticator</b>'ı açın.</li>
              <li><b>+</b> → <b>QR kodu tara</b> deyin ve aşağıdaki kodu okutun.</li>
              <li>Uygulamada beliren 6 haneli kodu girin.</li>
            </ol>
            <div className="mt-4 flex justify-center rounded-2xl bg-white p-3 ring-1 ring-line">
              {qr ? <img src={qr} alt="Google Authenticator QR kodu" width={220} height={220} /> : <Loader2 className="my-20 animate-spin text-ink-muted" />}
            </div>
            <div className="mt-3 rounded-2xl bg-card p-3">
              <p className="text-[11px] font-semibold text-ink-muted">QR okutamıyorsanız "Kurulum anahtarı gir" ile bu anahtarı yazın:</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="flex-1 break-all font-mono text-xs font-bold">{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard?.writeText(setup.secret).then(() => setCopied(true))}
                  aria-label="Anahtarı kopyala"
                  className="rounded-lg bg-surface p-2 text-ink-muted ring-1 ring-line"
                >
                  <Copy size={14} />
                </button>
              </div>
              {copied && <p className="mt-1 text-[11px] font-semibold text-green-600">Kopyalandı</p>}
            </div>
            <p className="mb-3 mt-4 text-sm font-bold">Authenticator'daki kod</p>
            <CodeInput value={code} onChange={setCode} disabled={busy} />
            {errorBox}
            {busy && <Loader2 size={18} className="mx-auto mt-4 animate-spin text-ink-muted" />}
          </div>
        )}
      </div>
    </div>
  );
}
