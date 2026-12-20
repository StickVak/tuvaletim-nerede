import { useState } from 'react';
import { Clock3, Eraser, Loader2, MailCheck, RotateCw, Trash2, UserX } from 'lucide-react';
import { ApiError, api } from '../api';
import CodeInput from './CodeInput';
import { DELETION_URL } from '../lib/legal';
import { useNow } from '../hooks/useNow';
import { formatWait, retryHint, secondsLeft, waitSecondsFromError } from '../lib/otp';
import { t } from '../lib/i18n';

const input = 'w-full rounded-2xl border-2 border-transparent bg-surface px-4 py-2.5 text-sm font-medium text-ink outline-none focus:border-red-500';

type Scope = 'data' | 'account';

interface CodeResponse {
  sentTo: string;
  expiresIn: number;
  resendIn: number;
}

const TEXT: Record<Scope, { title: string; lead: string; items: string[]; button: string }> = {
  data: {
    title: t('Verilerimi sil'),
    lead: t('Hesabınız ve girişiniz kalır. Şunlar kalıcı olarak silinir:'),
    items: [t('Puanlarınız ve yorumlarınız'), 'Favorileriniz', 'Durum bildirimleriniz', t('Onay bekleyen önerileriniz ve fotoğrafları'), t('Profil fotoğrafınız ve hakkımda yazınız')],
    button: t('Verilerimi kalıcı olarak sil'),
  },
  account: {
    title: t('Hesabımı sil'),
    lead: t('Hesabınız ve ona bağlı her şey kalıcı olarak silinir, tüm cihazlarda oturumunuz kapanır:'),
    items: [t('Kullanıcı adınız, e-postanız ve şifreniz'), t('Puanlarınız, yorumlarınız, favorileriniz ve bildirimleriniz'), t('Onay bekleyen önerileriniz ve profil fotoğrafınız'), t('Oturum açık cihaz kayıtlarınız')],
    button: t('Hesabımı kalıcı olarak sil'),
  },
};

/**
 * Profil → Hesap ve veriler (Google Play: uygulama içinden hesap silme şartı).
 * Onay: şifresi olan hesapta şifre, yalnızca Google ile açılmış hesapta e-postaya gelen kod. Geri alınamaz.
 */
export default function DeleteSection({
  hasPassword,
  onDeleted,
}: {
  hasPassword: boolean;
  onDeleted: (scope: Scope) => void;
}) {
  const [scope, setScope] = useState<Scope | null>(null);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<CodeResponse | null>(null);
  const [busy, setBusy] = useState<'send' | 'delete' | null>(null);
  const [error, setError] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, syncNow] = useNow(Boolean(sent) || waitUntil > Date.now());
  const resendIn = secondsLeft(resendAt, now);
  const expiresIn = secondsLeft(expiresAt, now);
  const wait = secondsLeft(waitUntil, now);
  const useCode = !hasPassword;

  const open = (s: Scope | null) => {
    setScope(s);
    setPassword('');
    setCode('');
    setError('');
  };

  const fail = (e: unknown) => {
    const w = waitSecondsFromError(e instanceof ApiError ? e : null);
    if (w) {
      setWaitUntil(Date.now() + w * 1000);
      syncNow();
    }
    setError((e as Error).message);
  };

  const sendCode = async () => {
    setBusy('send');
    setError('');
    try {
      const r = await api<CodeResponse>('/profile/delete/code', { method: 'POST' });
      const sentAt = Date.now();
      setSent(r);
      setResendAt(sentAt + r.resendIn * 1000);
      setExpiresAt(sentAt + r.expiresIn * 1000);
      setWaitUntil(0);
      syncNow();
      setCode('');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    if (!scope) return;
    setBusy('delete');
    setError('');
    try {
      await api('/profile/delete', { method: 'POST', body: useCode ? { scope, code } : { scope, password } });
      setBusy(null);
      open(null);
      onDeleted(scope);
    } catch (e) {
      fail(e);
      if (e instanceof ApiError && e.field === 'code') setCode('');
      setBusy(null);
    }
  };

  const ready = (useCode ? code.length === 6 : password.length > 0) && !busy && wait === 0;

  return (
    <section className="mt-6" aria-labelledby="delete-heading">
      <h3 id="delete-heading" className="flex items-center gap-2 text-sm font-extrabold">
        <Trash2 size={15} /> {t('Hesap ve veriler')}
      </h3>
      <p className="mt-1 text-xs text-ink-muted">
        {t('Katkılarınızı ya da hesabınızı buradan kendiniz silebilirsiniz.')}{' '}
        <a href={DELETION_URL} target="_blank" rel="noopener" className="underline underline-offset-2">{t('Neler silinir?')}</a>
      </p>

      {!scope ? (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => open('data')} className="flex items-center justify-center gap-1.5 rounded-2xl bg-card py-3 text-sm font-bold text-ink">
            <Eraser size={15} /> {t('Verilerimi sil')}
          </button>
          <button type="button" onClick={() => open('account')} className="flex items-center justify-center gap-1.5 rounded-2xl bg-card py-3 text-sm font-bold text-red-600">
            <UserX size={15} /> {t('Hesabımı sil')}
          </button>
        </div>
      ) : (
        <div className="mt-2 space-y-2 rounded-2xl bg-red-500/10 p-3" role="alertdialog" aria-labelledby="delete-confirm-title">
          <p id="delete-confirm-title" className="text-sm font-extrabold text-red-700 dark:text-red-400">{TEXT[scope].title}</p>
          <p className="text-sm text-ink-soft">{TEXT[scope].lead}</p>
          <ul className="list-disc space-y-0.5 pl-5 text-sm text-ink-soft">
            {TEXT[scope].items.map((t) => <li key={t}>{t}</li>)}
          </ul>
          <p className="text-xs text-ink-muted">{t('Eklediğiniz ve yayınlanmış mekanlar adınız kaldırılarak haritada kalır. Bu işlem geri alınamaz.')}</p>

          {!useCode ? (
            <input type="password" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} placeholder={t('Onay için şifreniz')} aria-label={t('Onay için şifreniz')} autoComplete="current-password" className={input} />
          ) : !sent ? (
            <button type="button" onClick={() => void sendCode()} disabled={busy !== null || wait > 0} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-surface py-3 text-sm font-bold text-ink disabled:opacity-50">
              {busy === 'send' ? <Loader2 size={16} className="animate-spin" /> : <MailCheck size={16} />} {t('Onay kodunu e-postama gönder')}
            </button>
          ) : (
            <>
              <p className="flex items-start gap-2 text-sm text-ink" role="status">
                <MailCheck size={16} className="mt-0.5 shrink-0" /> <span>{t('Kod')}{' '}<b>{sent.sentTo}</b> {t('adresine gönderildi.')}</span>
              </p>
              <CodeInput value={code} disabled={busy === 'delete'} onChange={(v) => { setCode(v); if (v) setError(''); }} />
              <div className="flex items-center justify-between px-1 text-xs font-semibold">
                <span className={expiresIn > 0 ? 'text-ink-muted' : 'text-red-600'} aria-live="polite">
                  {expiresIn > 0 ? t('Kod {v0} içinde geçersiz olur', { v0: formatWait(expiresIn) }) : t('Kodun süresi doldu')}
                </span>
                <button type="button" onClick={() => void sendCode()} disabled={busy !== null || resendIn > 0} className="flex items-center gap-1 text-ink underline disabled:text-ink-muted disabled:no-underline">
                  <RotateCw size={13} /> {resendIn > 0 ? t('Tekrar gönder ({resendIn} sn)', { resendIn }) : t('Kodu tekrar gönder')}
                </button>
              </div>
            </>
          )}

          {error && (
            <div role="alert" className="rounded-xl bg-surface px-3 py-2 text-sm font-semibold text-red-600">
              <p>{error}</p>
              {wait > 0 && (
                <p className="mt-1 flex items-center gap-1.5 text-xs font-bold" aria-live="polite">
                  <Clock3 size={13} /> {retryHint(wait)}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => open(null)} disabled={busy === 'delete'} className="rounded-xl bg-surface py-2.5 text-sm font-bold text-ink">{t('Vazgeç')}</button>
            <button type="button" onClick={() => void confirm()} disabled={!ready} className="flex items-center justify-center gap-1.5 rounded-xl bg-red-600 py-2.5 text-sm font-bold text-white disabled:opacity-50">
              {busy === 'delete' && <Loader2 size={14} className="animate-spin" />} {TEXT[scope].button}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
