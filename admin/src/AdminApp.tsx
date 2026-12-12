import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTheme } from '../../src/hooks/useTheme';
import { auth, SESSION_EXPIRED_EVENT, type Session } from './api';
import AdminLogin from './AdminLogin';
import AdminPanel from './AdminPanel';

/** 10 dakika işlem yapılmazsa oturum kapanır (sunucuda da aynı süre: admin/server/app.js SESSION_IDLE_MS) */
const IDLE_MS = 10 * 60 * 1000;
/** Kullanıcı etkinken sunucudaki süre en fazla bu aralıkla uzatılır */
const PING_MS = 2 * 60 * 1000;
/**
 * Bu sekmede giriş yapıldı işareti (sessionStorage sekme kapanınca silinir): işaret yoksa açık sunucu oturumu da
 * kapatılır — sayfa kapatılıp yeniden açılınca kod yeniden istenir.
 */
const TAB_KEY = 'tn.admin.tab';

const tabFlag = {
  get: () => {
    try {
      return sessionStorage.getItem(TAB_KEY) === '1';
    } catch {
      return false;
    }
  },
  set: (on: boolean) => {
    try {
      if (on) sessionStorage.setItem(TAB_KEY, '1');
      else sessionStorage.removeItem(TAB_KEY);
    } catch {
      /* depolama kapalı: her açılışta giriş istenir */
    }
  },
};

export default function AdminApp() {
  useTheme(); // sistem/kayıtlı tema
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  const lastActivity = useRef(Date.now());
  const lastPing = useRef(Date.now());

  const end = useCallback(async (reason: string | null) => {
    tabFlag.set(false);
    await auth.logout().catch(() => undefined);
    setNotice(reason);
    setSession(null);
  }, []);

  useEffect(() => {
    // Yeni sekme / sayfa kapatılıp açıldı: önceki oturum kullanılmaz
    if (!tabFlag.get()) {
      void auth.logout().catch(() => undefined).finally(() => setSession(null));
    } else {
      auth.me().then(setSession, () => setSession(null));
    }
    const expired = () => void end('Oturumunuz sona erdi. Lütfen yeniden giriş yapın.');
    window.addEventListener(SESSION_EXPIRED_EVENT, expired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expired);
  }, [end]);

  // İşlemsizlik takibi: dokunma, tıklama, tuş, kaydırma
  useEffect(() => {
    if (!session) return;
    const touch = () => (lastActivity.current = Date.now());
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
    events.forEach((ev) => window.addEventListener(ev, touch, { passive: true, capture: true }));
    const check = () => {
      const now = Date.now();
      if (now - lastActivity.current >= IDLE_MS) {
        void end('10 dakika işlem yapılmadığı için oturum kapatıldı.');
        return;
      }
      // Etkinse sunucudaki süre uzatılır (yalnızca okuma yaparken istek gitmeyebilir)
      if (lastActivity.current > lastPing.current && now - lastPing.current >= PING_MS) {
        lastPing.current = now;
        auth.ping().catch(() => void end('Oturumunuz sona erdi. Lütfen yeniden giriş yapın.'));
      }
    };
    const timer = window.setInterval(check, 15_000);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, touch, { capture: true }));
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [session, end]);

  const login = useCallback((s: Session) => {
    tabFlag.set(true);
    lastActivity.current = Date.now();
    lastPing.current = Date.now();
    setNotice(null);
    setSession(s);
  }, []);

  if (session === undefined) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-card">
        <Loader2 className="animate-spin text-ink-muted" />
      </div>
    );
  }
  if (!session) return <AdminLogin onLogin={login} notice={notice} />;
  return <AdminPanel appUrl={session.appUrl} onLogout={() => void end(null)} />;
}
