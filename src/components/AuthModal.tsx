import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Clock3, Eye, EyeOff, Loader2, MailCheck, RotateCw, X } from 'lucide-react';
import { useAuth, type AuthMode } from '../hooks/useAuth';
import { ApiError, api } from '../api';
import CodeInput from './CodeInput';
import ForgotPassword from './ForgotPassword';
import { useNow } from '../hooks/useNow';
import { PrivacyLink, TERMS_REQUIRED, TermsLink } from '../lib/legal';
import { failureTitle, formatWait, resendLabel, retryHint, secondsLeft, sendButton, waitSecondsFromError } from '../lib/otp';
import { isNativeApp, startGoogleLogin } from '../lib/nativeAuth';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { lang, t } from '../lib/i18n';

const input =
  'w-full rounded-2xl border-2 border-transparent bg-card px-4 py-3 text-[15px] font-medium text-ink outline-none transition placeholder:text-ink-muted focus:border-brand-dark';

const USERNAME_RE = /^[\p{L}\p{N}_.-]{3,30}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Google "G" logosu (Google'ın marka yönergelerindeki dört renkli simge) */
function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}


export default function AuthModal({ onWelcome }: { onWelcome: (username: string) => void }) {
  const dialogRef = useDialogFocus<HTMLDivElement>({});
  const { authMode, openAuth, closeAuth, login, sendCode, register } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  // Güvenilir cihaz: işaretliyse bu cihazda oturum kalıcıdır (sonraki açılışlarda giriş ekranı gelmez)
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  // Alan bazlı uyarı (ör. 409: e-posta / kullanıcı adı zaten kayıtlı) ilgili kutunun altında gösterilir
  const [fieldError, setFieldError] = useState<{ field: 'username' | 'email' | 'terms'; text: string } | null>(null);
  // Hizmet Şartları + Gizlilik Politikası onayı: kayıtta (e-posta ya da Google) zorunlu
  const [terms, setTerms] = useState(false);
  const termsRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // "Google ile Giriş Yap" yalnızca sunucuda GOOGLE_CLIENT_ID/SECRET tanımlıysa görünür
  const [googleOn, setGoogleOn] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  useEffect(() => {
    api<{ google: boolean }>('/auth/providers', { silent: true })
      .then((r) => setGoogleOn(Boolean(r?.google)))
      .catch(() => setGoogleOn(false));
  }, []);
  // Kayıt 2. adımı: e-postaya gönderilen kod
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [code, setCode] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  // Kod isteği sürüyor mu (çift tıklama / Enter ile çift istek engeli: state güncellenmeden de geçerli)
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  // Form adımındaki bekleme: rate-limit ya da gönderim hatası sonrası "ne zaman tekrar deneyebilirim"
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, syncNow] = useNow(step === 'code' || cooldownUntil > Date.now());
  // "Şifremi unuttum" ekranı (giriş sekmesinden açılır)
  const [forgot, setForgot] = useState(false);
  // Son giriş denemesi "kullanıcı adı veya şifre hatalı" ile bitti mi (hata kutusunda sıfırlama önerisi)
  const [loginFailed, setLoginFailed] = useState(false);

  if (!authMode) return null;
  if (forgot) {
    return (
      <ForgotPassword
        initialEmail={username}
        onBack={() => setForgot(false)}
        onClose={() => {
          setForgot(false);
          closeAuth();
        }}
        onDone={(mail) => {
          // Tüm oturumlar sunucuda kapatıldı: yeni şifreyle temiz giriş
          setForgot(false);
          setUsername(mail);
          setPassword('');
          setError('');
          setNotice({ tone: 'ok', text: t('Şifreniz güncellendi. Yeni şifrenizle giriş yapın.') });
          openAuth('login');
        }}
      />
    );
  }
  const isRegister = authMode === 'register';
  const onCodeStep = isRegister && step === 'code';
  const resendIn = secondsLeft(resendAt, now);
  const expiresIn = secondsLeft(expiresAt, now);
  const cooldown = secondsLeft(cooldownUntil, now);
  const sendBtn = sendButton({ busy: sending, wait: cooldown });

  const needTerms = () => {
    setFieldError({ field: 'terms', text: TERMS_REQUIRED });
    termsRef.current?.focus();
  };

  /** Google'a yönlendir; dönüşte oturum sessizce açılır. terms=1: şartlar kabul edildi (yeni hesap için zorunlu) */
  const startGoogle = () => {
    if (isRegister && !terms) return needTerms();
    setGoogleBusy(true);
    // Android uygulamasında telefonun tarayıcısında açılır (Google, uygulama içi girişi engeller): lib/nativeAuth.ts
    void startGoogleLogin(true).finally(() => isNativeApp() && setGoogleBusy(false));
  };

  const switchTo = (m: AuthMode) => {
    setError('');
    setFieldError(null);
    setNotice(null);
    setStep('form');
    openAuth(m);
  };

  /** Kod iste (ilk gönderim ya da tekrar gönder). Aynı anda yalnızca bir istek. */
  const requestCode = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError('');
    setNotice(null);
    const fromCodeStep = step === 'code';
    try {
      const r = await sendCode(email.trim(), username.trim());
      const sentAt = Date.now();
      setResendAt(sentAt + r.resendIn * 1000);
      setExpiresAt(sentAt + r.expiresIn * 1000);
      setCooldownUntil(0);
      syncNow();
      setCode('');
      setStep('code');
      if (r.delivery === 'uncertain') {
        // Sağlayıcı geç yanıt verdi: kod yine de gelebilir; kısa süre sonra yenisi istenebilir
        setNotice({ tone: 'warn', text: r.message ?? t('E-posta gönderimi gecikiyor; kod birkaç dakika içinde gelebilir.') });
      } else if (fromCodeStep) {
        setNotice({ tone: 'ok', text: t('Yeni kod gönderildi. En son gelen kodu kullanın.') });
      }
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr && (apiErr.field === 'email' || apiErr.field === 'username')) {
        // 409 / 400: ilgili alanın altında net uyarı (kod gönderilmedi)
        setFieldError({ field: apiErr.field, text: apiErr.message });
        if (fromCodeStep) setStep('form');
        return;
      }
      const wait = waitSecondsFromError(apiErr);
      if (wait) {
        const until = Date.now() + wait * 1000;
        if (fromCodeStep) setResendAt(until);
        else setCooldownUntil(until);
        syncNow();
      }
      // Bekleme varsa başlık + canlı geri sayım; yoksa sunucunun mesajı
      setError(wait && apiErr ? failureTitle(apiErr) : (err as Error).message);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const verify = async (c = code) => {
    if (c.length !== 6) return setError(t('E-postanıza gelen 6 haneli kodu girin.'));
    setBusy(true);
    setError('');
    try {
      const u = await register(username.trim(), email.trim(), password, c, remember, terms);
      setPassword('');
      setStep('form');
      onWelcome(u.username);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr && (apiErr.field === 'email' || apiErr.field === 'username' || apiErr.field === 'terms')) {
        // Kod doğrulanırken bu ad/e-posta başkası tarafından alındıysa forma dön ve alanı işaretle
        setStep('form');
        setFieldError({ field: apiErr.field, text: apiErr.message });
        return;
      }
      setError((err as Error).message);
      setCode(''); // hatalı/süresi dolmuş kod: kutuları temizle, ilk kutuya dön
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (onCodeStep) return verify();
    if (isRegister) {
      if (!USERNAME_RE.test(username.trim())) return setError(t('Kullanıcı adı 3-30 karakter olmalı; harf, rakam, _ . - kullanılabilir.'));
      if (!EMAIL_RE.test(email.trim())) return setError(t('Geçerli bir e-posta adresi girin.'));
      if (password.length < 6) return setError(t('Şifre en az 6 karakter olmalı.'));
      if (!terms) return needTerms();
      if (cooldown > 0 || sending) return; // bekleme sürerken Enter ile de gönderilmez
      return requestCode();
    }
    setBusy(true);
    setError('');
    try {
      const u = await login(username.trim(), password, remember);
      setPassword('');
      onWelcome(u.username);
    } catch (err) {
      setLoginFailed(err instanceof ApiError && err.status === 401);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={dialogRef} className="absolute inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={isRegister ? t('Kayıt ol') : t('Giriş yap')}>
      <div className="absolute inset-0 animate-fade-in bg-black/50" onClick={closeAuth} />
      <form onSubmit={submit} noValidate className="relative w-full max-w-sm animate-sheet-in rounded-t-[32px] bg-surface p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:animate-slide-up sm:rounded-[32px]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-ink">{onCodeStep ? t('E-postanızı doğrulayın') : isRegister ? t('Kayıt Ol') : t('Giriş Yap')}</h2>
            <p className="text-xs text-ink-muted">{onCodeStep ? t('Son adım: 6 haneli kod') : t('Tuvalet eklemek ve puanlamak için')}</p>
          </div>
          <button type="button" onClick={closeAuth} aria-label={t('Kapat')} className="rounded-full bg-card p-2 text-ink">
            <X size={18} />
          </button>
        </div>

        {onCodeStep ? (
          <div className="mt-5">
            <div className="flex items-start gap-3 rounded-2xl bg-brand-soft p-3.5 text-sm text-ink">
              <MailCheck size={20} className="mt-0.5 shrink-0" />
              <p>
                <b className="break-all">{email.trim()}</b> {t('adresine 6 haneli bir kod gönderdik. Gelen kutunuzu (ve gereksiz klasörünü) kontrol edin.')}
              </p>
            </div>

            <div className="mt-4">
              <CodeInput
                value={code}
                disabled={busy}
                onChange={(v) => {
                  setCode(v);
                  if (v) setError('');
                  if (v.length === 6) void verify(v); // tamamlanınca otomatik doğrula
                }}
              />
            </div>

            <div className="mt-3 flex items-center justify-between text-xs font-semibold">
              <span className={expiresIn > 0 ? 'text-ink-muted' : 'text-red-600'} aria-live="polite">
                {expiresIn > 0 ? t('Kod {v0} içinde geçersiz olur', { v0: formatWait(expiresIn) }) : t('Kodun süresi doldu')}
              </span>
              <button
                type="button"
                onClick={() => void requestCode()}
                disabled={busy || sending || resendIn > 0}
                aria-busy={sending}
                className="flex items-center gap-1 rounded-full px-2 py-1 text-ink disabled:text-ink-muted"
              >
                {sending ? <Loader2 size={13} className="animate-spin" /> : <RotateCw size={13} />} {resendLabel({ busy: sending, wait: resendIn })}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-card p-1" role="tablist">
              {(['login', 'register'] as AuthMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={authMode === m}
                  onClick={() => switchTo(m)}
                  className={`rounded-xl py-2.5 text-sm font-bold transition ${authMode === m ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}
                >
                  {m === 'login' ? t('Giriş Yap') : t('Kayıt Ol')}
                </button>
              ))}
            </div>

            {googleOn && (
              <>
                <button
                  type="button"
                  onClick={startGoogle}
                  disabled={googleBusy}
                  className="mt-4 flex w-full items-center justify-center gap-3 rounded-2xl bg-surface py-3 text-[15px] font-bold text-ink ring-1 ring-line transition hover:bg-card disabled:opacity-60"
                >
                  {googleBusy ? <Loader2 size={18} className="animate-spin" /> : <GoogleLogo />} {t('Google ile devam et')}
                </button>
                {/* Girişte Google yeni hesap da açabilir: devam etmek şartların kabulüdür (kayıtta ayrıca onay kutusu var) */}
                {!isRegister && (
                  <p className="mt-2 px-1 text-center text-xs leading-snug text-ink-muted">
                    {t('Google ile devam ederek')}{' '}<TermsLink className="font-semibold text-ink-soft underline" />{t('\'nı ve')}{' '}
                    <PrivacyLink className="font-semibold text-ink-soft underline" />{t('\'nı kabul etmiş olursunuz.')}
                  </p>
                )}
                <div className="mt-3 flex items-center gap-3 text-xs font-semibold text-ink-muted" aria-hidden>
                  <span className="h-px flex-1 bg-line" /> {t('veya')}{' '}<span className="h-px flex-1 bg-line" />
                </div>
              </>
            )}

            <div className={`${googleOn ? 'mt-3' : 'mt-4'} space-y-3`}>
              <div>
                <label htmlFor="auth-username" className="mb-1 block px-1 text-xs font-bold text-ink-soft">{isRegister ? t('Kullanıcı adı') : t('Kullanıcı adı veya e-posta')}</label>
                <input
                  id="auth-username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (fieldError?.field === 'username') setFieldError(null);
                  }}
                  aria-invalid={fieldError?.field === 'username'}
                  aria-describedby={fieldError?.field === 'username' ? 'username-error' : undefined}
                  autoComplete="username"
                  autoFocus
                  className={`${input} ${fieldError?.field === 'username' ? '!border-red-500' : ''}`}
                />
                {isRegister && fieldError?.field === 'username' && (
                  <p id="username-error" role="alert" className="mt-1.5 px-1 text-xs font-semibold text-red-600">{fieldError.text}</p>
                )}
              </div>
              {isRegister && (
                <div>
                  <label htmlFor="auth-email" className="mb-1 block px-1 text-xs font-bold text-ink-soft">{t('E-posta')}</label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (fieldError?.field === 'email') setFieldError(null);
                    }}
                    placeholder={t('ornek@eposta.com')}
                    aria-invalid={fieldError?.field === 'email'}
                    aria-describedby={fieldError?.field === 'email' ? 'email-error' : undefined}
                    autoComplete="email"
                    className={`${input} ${fieldError?.field === 'email' ? '!border-red-500' : ''}`}
                  />
                  {fieldError?.field === 'email' && (
                    <p id="email-error" role="alert" className="mt-1.5 flex flex-wrap items-center gap-x-1 px-1 text-xs font-semibold text-red-600">
                      {fieldError.text}
                      <button type="button" onClick={() => switchTo('login')} className="font-bold text-ink underline">{t('Giriş yap')}</button>
                    </p>
                  )}
                </div>
              )}
              <label htmlFor="auth-password" className="mb-1 block px-1 text-xs font-bold text-ink-soft">{isRegister ? t('Şifre (en az 6 karakter)') : t('Şifre')}</label>
              <div className="relative !mt-0">
                <input
                  id="auth-password"
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  className={`${input} pr-12`}
                />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? t('Şifreyi gizle') : t('Şifreyi göster')} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted">
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {!isRegister && (
                <div className="-mt-1 flex justify-end px-1">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setNotice(null);
                      setForgot(true);
                    }}
                    className="text-sm font-bold text-ink underline underline-offset-2 hover:text-brand-dark"
                  >
                    {t('Şifremi unuttum')}
                  </button>
                </div>
              )}
              <label className="flex cursor-pointer items-start gap-2.5 px-1 text-sm text-ink">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#FFC300]" />
                <span>
                  <b className="font-semibold">{t('Bu cihazı hatırla')}</b>
                  <span className="block text-xs text-ink-muted">{t('Bu cihazda tekrar giriş yapmanız gerekmez. Ortak kullanılan cihazlarda işareti kaldırın.')}</span>
                </span>
              </label>
              {isRegister && (
                <div>
                  <label className="flex cursor-pointer items-start gap-2.5 px-1 text-sm text-ink">
                    <input
                      ref={termsRef}
                      type="checkbox"
                      checked={terms}
                      onChange={(e) => {
                        setTerms(e.target.checked);
                        if (e.target.checked && fieldError?.field === 'terms') setFieldError(null);
                      }}
                      required
                      aria-invalid={fieldError?.field === 'terms'}
                      aria-describedby={fieldError?.field === 'terms' ? 'terms-error' : undefined}
                      data-testid="accept-terms"
                      className="mt-0.5 h-4 w-4 accent-[#FFC300]"
                    />
                    <span>
                      {lang === 'en' && 'I have read and accept the '}
                      <TermsLink />{t('\'nı ve')}{' '}<PrivacyLink />{t('\'nı okudum, kabul ediyorum.')}
                    </span>
                  </label>
                  {fieldError?.field === 'terms' && (
                    <p id="terms-error" role="alert" className="mt-1.5 px-1 text-xs font-semibold text-red-600">{fieldError.text}</p>
                  )}
                </div>
              )}
              {isRegister && <p className="px-1 text-xs text-ink-muted">{t('E-postanıza gönderilecek 6 haneli kodla hesabınızı doğrulayacaksınız.')}</p>}
            </div>
          </>
        )}

        {notice && !error && (
          <p
            role="status"
            className={`mt-3 flex items-start gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
              notice.tone === 'warn' ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300' : 'bg-green-500/10 text-green-700 dark:text-green-400'
            }`}
          >
            {notice.tone === 'warn' && <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
            {notice.text}
          </p>
        )}
        {error && (
          <div role="alert" className="mt-3 rounded-xl bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-600">
            <p>{error}</p>
            {!isRegister && loginFailed && (
              <button type="button" onClick={() => { setError(''); setNotice(null); setForgot(true); }} className="mt-1 text-xs font-bold text-ink underline">
                {t('Şifrenizi mi unuttunuz? Kodla sıfırlayın')}
              </button>
            )}
            {/* Ne zaman tekrar denenebileceği: canlı geri sayım (form adımı ya da kod adımındaki tekrar gönder) */}
            {(onCodeStep ? resendAt > 0 && resendIn > 0 : cooldownUntil > 0) && (
              <p className="mt-1 flex items-center gap-1.5 text-xs font-bold" aria-live="polite" data-testid="retry-countdown">
                <Clock3 size={13} /> {retryHint(onCodeStep ? resendIn : cooldown)}
              </p>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={
            busy ||
            sending ||
            (onCodeStep ? code.length !== 6 : !username || !password || (isRegister && (!email || sendBtn.disabled)))
          }
          aria-busy={busy || sending}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-3.5 text-base font-extrabold text-onbrand transition hover:bg-brand-dark disabled:opacity-50"
        >
          {(busy || (sending && !onCodeStep)) && <Loader2 size={18} className="animate-spin" />}
          {!busy && !sending && !onCodeStep && isRegister && cooldown > 0 && <Clock3 size={18} />}
          {onCodeStep ? t('Doğrula ve Hesap Oluştur') : isRegister ? sendBtn.label : t('Giriş Yap')}
        </button>

        {onCodeStep && (
          <button
            type="button"
            onClick={() => {
              setStep('form');
              setError('');
              setNotice(null);
            }}
            className="mx-auto mt-3 flex items-center gap-1 text-sm font-semibold text-ink-soft hover:text-ink"
          >
            <ArrowLeft size={15} /> {t('E-postayı değiştir')}
          </button>
        )}
      </form>
    </div>
  );
}
