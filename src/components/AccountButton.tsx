import { LogOut, UserRound } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import Avatar from './Avatar';
import { t } from '../lib/i18n';

/**
 * Mobil üst çubuk (bar): tek yuvarlak profil düğmesi — girişsizse giriş penceresini (oradan kayıt), girişliyse profili açar;
 * çıkış profil penceresinde. Masaüstü yan panel: Giriş Yap + Kayıt Ol · kullanıcı adı + Çıkış Yap.
 */
export default function AccountButton({ variant, onOpenProfile }: { variant: 'bar' | 'sidebar'; onOpenProfile: () => void }) {
  const { user, openAuth, logout } = useAuth();
  const bar = variant === 'bar';
  const pill = bar ? 'h-10 rounded-full px-3.5 text-xs shadow-float' : 'h-10 rounded-2xl px-4 text-sm';

  if (bar) {
    return (
      <button
        type="button"
        onClick={() => (user ? onOpenProfile() : openAuth('login'))}
        aria-label={user ? 'Profilim' : t('Giriş yap ya da kayıt ol')}
        title={user ? 'Profilim' : t('Giriş yap ya da kayıt ol')}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-surface text-ink shadow-float transition active:scale-95"
      >
        {user ? <Avatar name={user.displayName} url={user.avatarUrl} size={38} /> : <UserRound size={22} />}
      </button>
    );
  }

  if (!user) {
    return (
      <div className={`flex gap-2 ${bar ? '' : 'w-full'}`}>
        <button type="button" onClick={() => openAuth('login')} className={`${pill} bg-surface font-bold text-ink ring-1 ring-line ${bar ? '' : 'flex-1'}`}>
          {t('Giriş Yap')}
        </button>
        <button type="button" onClick={() => openAuth('register')} className={`${pill} bg-brand font-bold text-onbrand ${bar ? '' : 'flex-1'}`}>
          {t('Kayıt Ol')}
        </button>
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-2 ${bar ? '' : 'w-full'}`}>
      <button
        type="button"
        onClick={onOpenProfile}
        aria-label={t('Profilim')}
        className={`${pill} flex min-w-0 items-center gap-1.5 bg-surface !pl-1 font-bold text-ink ring-1 ring-line ${bar ? 'max-w-[140px]' : 'flex-1'}`}
      >
        <Avatar name={user.displayName} url={user.avatarUrl} size={30} />
        <span className="truncate">{user.displayName}</span>
      </button>
      <button type="button" onClick={logout} className={`${pill} flex shrink-0 items-center gap-1.5 bg-surface font-bold text-ink ring-1 ring-line`}>
        <LogOut size={14} /> {t('Çıkış Yap')}
      </button>
    </div>
  );
}
