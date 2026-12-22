import { useCallback, useEffect, useState } from 'react';
import { Accessibility, AlertTriangle, Baby, CheckCircle2, ChevronDown, Clock, ExternalLink, Heart, KeyRound, LogIn, MapPin, MessageSquareText, Navigation, PackageX, Send, Sofa, Sparkles, Toilet, Users, Wallet, Wrench, X } from 'lucide-react';
import type { Fee, PhotoCredit, Place, PlaceView, ReportType, ToiletType, Vote } from '../types';
import { relTime } from '../lib/time';
import Avatar from './Avatar';
import { api } from '../api';
import { useAuth } from '../hooks/useAuth';
import { CATEGORIES, placePhoto, voteFeeLabel } from '../lib/categories';
import { externalMapsUrl, formatDistanceWalk, formatScore } from '../lib/geo';
import StarRating from './StarRating';
import { PriceBadge } from './Badges';
import FeeVoteInput, { parsePrice } from './FeeVoteInput';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { t } from '../lib/i18n';
import AdSlot from './AdSlot';
import { AD_SLOTS } from '../lib/webAds';

interface Props {
  place: PlaceView;
  desktop: boolean;
  onClose: () => void;
  onVoted: (place: Place) => void;
  /** Uygulama içi yol tarifi */
  onRoute: (id: string) => void;
  onToggleFavorite: (place: PlaceView) => void;
  onReport: (id: string, type: ReportType) => void;
  onOpenUser: (userId: number) => void;
  /** Yeni puan verilince kutlama (güncellemede yalnızca bildirim) */
  onCelebrate?: (c: { title: string; text?: string }) => void;
  onToast: (text: string, tone?: 'success' | 'info' | 'error') => void;
}

type Review = Vote & { userId: number; username: string; displayName: string; avatarUrl: string | null; updatedAt: string };

const TOILET_TYPE_LABEL: Record<ToiletType, string> = { alafranga: t('Alafranga'), alaturka: t('Alaturka'), ikisi: t('Alafranga + Alaturka') };
const REPORTS: { type: ReportType; label: string; icon: typeof Wrench }[] = [
  { type: 'closed', label: t('Temizlik / Tadilat Nedeniyle Kapalı'), icon: Wrench },
  { type: 'no_supplies', label: t('Kağıt / Sabun Yok'), icon: PackageX },
  { type: 'crowded', label: t('Çok Kalabalık'), icon: Users },
  { type: 'open', label: t('Şu An Açık / Sorun Yok'), icon: CheckCircle2 },
];

/** Bilgi satırı: başlık solda, değer sağda; bilinmeyen değer için "Biliyor musun? Ekle" (puanlama formuna götürür) */
function InfoRow({ icon: Icon, label, children, onAdd }: { icon: typeof Sparkles; label: string; children?: React.ReactNode; onAdd?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <span className="flex items-center gap-2 text-sm font-semibold text-ink-soft"><Icon size={16} aria-hidden="true" /> {label}</span>
      {children ? (
        <span className="text-right text-sm font-bold text-ink">{children}</span>
      ) : onAdd ? (
        <button type="button" onClick={onAdd} className="text-right text-sm font-bold text-blue-700 underline underline-offset-2 dark:text-blue-300">
          {t('Biliyor musun? Ekle')}
        </button>
      ) : (
        <span className="text-right text-sm font-medium text-ink-muted">{t('Bilgi yok')}</span>
      )}
    </div>
  );
}

function ScoreBar({ label, icon: Icon, value }: { label: string; icon: typeof Sparkles; value: number }) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-semibold text-ink-soft">
        <span className="flex items-center gap-1.5"><Icon size={14} /> {label}</span>
        <span className="font-bold text-ink">{value ? formatScore(value) : '–'}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-brand-dark transition-all duration-500" style={{ width: `${(value / 5) * 100}%` }} />
      </div>
    </div>
  );
}

export default function PlaceDetail({ place, desktop, onClose, onVoted, onRoute, onToggleFavorite, onReport, onOpenUser, onToast, onCelebrate }: Props) {
  const dialogRef = useDialogFocus<HTMLDivElement>({ trap: !desktop });
  const auth = useAuth();
  const [thanked, setThanked] = useState(false);
  const goToVote = () => document.getElementById('puan-ver')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const cat = CATEGORIES[place.category];
  const CatIcon = cat.icon;
  const mine = place.myVote;
  const [cleanliness, setCleanliness] = useState(mine?.cleanliness ?? 0);
  const [comfort, setComfort] = useState(mine?.comfort ?? 0);
  const [fee, setFee] = useState<Fee | null>(mine ? mine.fee ?? (mine.isPaid ? 'paid' : 'free') : null);
  const [price, setPrice] = useState(mine?.priceAmount != null ? String(mine.priceAmount) : '');
  const [comment, setComment] = useState(mine?.comment ?? '');
  const [toiletType, setToiletType] = useState<ToiletType | null>(mine?.toiletType ?? null);
  const [publicAccess, setPublicAccess] = useState<boolean | null>(mine?.publicAccess ?? null);
  const [sending, setSending] = useState(false);
  const { stats } = place;
  const [reviews, setReviews] = useState<Review[]>([]);

  const loadReviews = useCallback(() => {
    api<Review[]>(`/places/${place.id}/reviews`).then(setReviews).catch(() => setReviews([]));
  }, [place.id]);
  useEffect(loadReviews, [loadReviews]);

  const send = async () => {
    if (!auth.requireAuth()) return;
    if (!cleanliness || !comfort) return onToast(t('Lütfen temizlik ve konfor için yıldız seçin.'), 'error');
    if (fee === null) return onToast(t('Lütfen ücret durumunu seçin: ücretsiz, ücretli ya da müşterilere.'), 'error');
    setSending(true);
    try {
      const updated = await api<Place>(`/places/${place.id}/vote`, {
        method: 'PUT',
        body: { cleanliness, comfort, fee, isPaid: fee === 'paid', priceAmount: fee === 'paid' ? parsePrice(price) : null, comment, toiletType, publicAccess },
      });
      onVoted(updated);
      loadReviews();
      setThanked(true);
      if (!mine && onCelebrate) onCelebrate({ title: t('Puanın kaydedildi!'), text: t('Teşekkürler, diğer kullanıcılara yol gösterdin.') });
      else onToast(mine ? t('Oyunuz güncellendi.') : t('Puanınız kaydedildi. Teşekkürler!'), 'success');
    } catch (e) {
      onToast((e as Error).message, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div ref={dialogRef} className={`absolute z-[45] ${desktop ? 'bottom-4 left-[432px] top-4 w-[400px]' : 'inset-0'}`} role="dialog" aria-modal={desktop ? undefined : true} aria-label={t('{name} detayı', { name: place.name })}>
      {!desktop && <div className="absolute inset-0 animate-fade-in bg-black/30" onClick={onClose} />}
      <div
        className={`flex flex-col overflow-hidden bg-surface shadow-sheet ${
          desktop ? 'h-full animate-slide-up rounded-[28px] ring-1 ring-line' : 'absolute inset-x-0 bottom-0 max-h-[88%] animate-sheet-in rounded-t-[30px]'
        }`}
      >
        <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain">
          <div className="relative">
            {/* Mobilde listeden açılınca kartın fotoğrafı buraya büyüyerek dönüşür (view-transition-name: tn-photo) */}
            <img
              src={placePhoto(place)}
              alt={place.name}
              className="h-48 w-full bg-card object-cover"
              style={desktop ? undefined : ({ viewTransitionName: 'tn-photo' } as React.CSSProperties)}
            />
            {place.photoCredit && <PhotoCreditLine credit={place.photoCredit} />}
            <button
              type="button"
              onClick={() => onToggleFavorite(place)}
              aria-label={place.isFavorite ? t('Favorilerden çıkar') : 'Favorilere ekle'}
              aria-pressed={place.isFavorite}
              className="absolute right-16 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 shadow-float"
            >
              <Heart size={19} className={place.isFavorite ? 'text-red-500' : 'text-[#1A1A1A]'} fill={place.isFavorite ? 'currentColor' : 'none'} />
            </button>
            <button type="button" onClick={onClose} aria-label={t('Kapat')} className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-[#1A1A1A] shadow-float">
              <X size={19} />
            </button>
            <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
              <span className="flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-[#1A1A1A]">
                <CatIcon size={14} /> {cat.label}
              </span>
              {place.source === 'user' && <span className="rounded-full bg-black/70 px-2.5 py-1.5 text-xs font-bold text-white">{t('Topluluk ekledi')}</span>}
            </div>
          </div>

          <div className="px-5 pb-6 pt-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl font-extrabold leading-tight text-ink">{place.name}</h2>
                {(place.address || place.district || place.province) && (
                  <p className="mt-1 flex items-start gap-1 text-sm text-ink-muted">
                    <MapPin size={14} className="mt-0.5 shrink-0" />
                    {[place.address, place.district && place.province ? `${place.district} / ${place.province}` : place.district || place.province].filter(Boolean).join(', ')}
                  </p>
                )}
              </div>
              <div className="shrink-0 rounded-2xl bg-brand px-3 py-2 text-center text-onbrand">
                <div className="text-xl font-extrabold leading-none">{stats.voteCount ? formatScore(stats.rating) : '–'}</div>
                <div className="mt-1 text-xs font-bold opacity-70">{stats.voteCount} {t('OY')}</div>
              </div>
            </div>

            {place.status.closed && (
              <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-2xl bg-orange-600 p-3 text-sm text-white">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                <span>
                  <b className="block">{t('Geçici Olarak Kapalı Bildirildi')}</b>
                  {t('Son 3 saatte')}{' '}{place.status.closedReports} {t('kullanıcı kapalı/arızalı olduğunu bildirdi.')}
                </span>
              </div>
            )}
            {(place.status.noSupplies > 0 || place.status.crowded > 0) && (
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
                {place.status.noSupplies > 0 && <span className="rounded-full bg-amber-500/15 px-3 py-1.5 text-amber-700 dark:text-amber-300">{t('Kağıt/sabun yok ·')}{' '}{place.status.noSupplies} {t('bildirim')}</span>}
                {place.status.crowded > 0 && <span className="rounded-full bg-amber-500/15 px-3 py-1.5 text-amber-700 dark:text-amber-300">{t('Çok kalabalık ·')}{' '}{place.status.crowded} {t('bildirim')}</span>}
              </div>
            )}

            <div className="mt-4 space-y-3 rounded-3xl bg-card p-4">
              {stats.voteCount ? (
                <>
                  <ScoreBar label={t('Temizlik')} icon={Sparkles} value={stats.cleanliness} />
                  <ScoreBar label={t('Konfor')} icon={Sofa} value={stats.comfort} />
                </>
              ) : (
                <p className="text-center text-sm font-semibold text-ink-muted">{t('Henüz puanlanmadı · İlk puanı siz verin')}</p>
              )}
            </div>

            <div className="mt-3 divide-y divide-line overflow-hidden rounded-3xl bg-card">
              <InfoRow icon={Accessibility} label={t('Engelli erişimi')}>{place.accessible ? 'Var' : undefined}</InfoRow>
              <InfoRow icon={KeyRound} label={t('Giriş')} onAdd={auth.user ? goToVote : undefined}>
                {place.publicAccess == null ? undefined : place.publicAccess ? t('Şifresiz') : t('Şifreli (müşteriye)')}
              </InfoRow>
              <InfoRow icon={Wallet} label={t('Ücret')}><PriceBadge stats={stats} size="md" /></InfoRow>
              <InfoRow icon={Clock} label={t('Saatler')}>{place.hours ?? undefined}</InfoRow>
              <InfoRow icon={Toilet} label={t('Tuvalet tipi')} onAdd={auth.user ? goToVote : undefined}>
                {place.toiletType ? TOILET_TYPE_LABEL[place.toiletType] : undefined}
              </InfoRow>
              {place.babyChanging && <InfoRow icon={Baby} label={t('Bebek bakım ünitesi')}>{t('Var')}</InfoRow>}
            </div>

            <button
              type="button"
              onClick={() => onRoute(place.id)}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-ink py-3.5 text-[15px] font-bold text-surface transition hover:opacity-90 active:scale-[.98]"
            >
              <Navigation size={18} className="text-brand dark:text-surface" fill="currentColor" />
              {t('Yol Tarifi')}{place.distance !== null && ` · ${formatDistanceWalk(place.distance)}`}
            </button>
            <a
              href={externalMapsUrl(place)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl py-2.5 text-sm font-bold text-ink-soft ring-1 ring-line transition hover:text-ink"
            >
              <ExternalLink size={15} aria-hidden="true" /> {t('Haritalar\'da aç')}
            </a>

            <section className="mt-5" aria-label={t('Şu anki durum')}>
              <h3 className="text-sm font-extrabold text-ink">{t('Şu anki durum')}</h3>
              <p className="mt-1 text-sm text-ink-soft">
                {place.status.closed || place.status.noSupplies > 0 || place.status.crowded > 0
                  ? t('Son 3 saatteki bildirimler yukarıda.')
                  : t('Son 3 saatte sorun bildirilmedi.')}
              </p>
              {/* Bildirim düğmeleri ikincil: yanlışlıkla basılmasın diye kapalı başlar */}
              <details className="group mt-2 rounded-2xl ring-1 ring-line">
                <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-sm font-bold text-ink [&::-webkit-details-marker]:hidden">
                  {t('Bir sorun mu var? Durum bildir')}
                  <ChevronDown size={16} className="transition group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="grid grid-cols-1 gap-1.5 px-2 pb-2">
                  {REPORTS.map((r) => (
                    <button
                      key={r.type}
                      type="button"
                      onClick={() => onReport(place.id, r.type)}
                      className="flex items-center gap-2 rounded-2xl bg-card px-3.5 py-2.5 text-left text-sm font-semibold text-ink ring-1 ring-line transition hover:ring-orange-500"
                    >
                      <r.icon size={16} className={r.type === 'open' ? 'text-green-600' : 'text-orange-600'} /> {r.label}
                    </button>
                  ))}
                </div>
              </details>
            </section>

            <section id="puan-ver" className="mt-6 scroll-mt-4 rounded-3xl border-2 border-brand bg-brand/10 p-4" aria-label={t('Puan ver')}>
              <h3 className="text-base font-extrabold text-ink">{mine ? t('Oyunuz') : t('Bu tuvaleti puanla')}</h3>
              {!auth.user ? (
                <button type="button" onClick={() => auth.openAuth('login')} className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand py-3 text-sm font-extrabold text-onbrand">
                  <LogIn size={16} /> {t('Puan vermek için giriş yapın')}
                </button>
              ) : (
                <>
                  <div className="mt-3 space-y-1">
                    <div className="flex items-center justify-between rounded-2xl bg-surface px-3 py-1.5">
                      <span className="text-sm font-bold text-ink">{t('Temizlik')}</span>
                      <StarRating value={cleanliness} onChange={setCleanliness} size={24} label={t('Temizlik puanı')} />
                    </div>
                    <div className="flex items-center justify-between rounded-2xl bg-surface px-3 py-1.5">
                      <span className="text-sm font-bold text-ink">{t('Konfor')}</span>
                      <StarRating value={comfort} onChange={setComfort} size={24} label={t('Konfor puanı')} />
                    </div>
                  </div>
                  <div className="mt-2">
                    <FeeVoteInput fee={fee} price={price} onChange={(f, v) => { setFee(f); setPrice(v); }} />
                  </div>
                  <div className="mt-2" role="radiogroup" aria-label={t('Tuvalet tipi')}>
                    <span className="mb-1 block text-xs font-bold text-ink-soft">{t('Tuvalet tipi (isteğe bağlı)')}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(TOILET_TYPE_LABEL) as ToiletType[]).map((tt) => (
                        <button
                          key={tt}
                          type="button"
                          role="radio"
                          aria-checked={toiletType === tt}
                          onClick={() => setToiletType(toiletType === tt ? null : tt)}
                          className={`rounded-full px-3 py-1.5 text-xs font-bold ${toiletType === tt ? 'bg-night text-white' : 'bg-surface text-ink-soft ring-1 ring-line'}`}
                        >
                          {tt === 'ikisi' ? t('İkisi de') : TOILET_TYPE_LABEL[tt]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2" role="radiogroup" aria-label={t('Tuvalet şifreli miydi?')}>
                    <span className="mb-1 block text-xs font-bold text-ink-soft">{t('Tuvalet şifreli miydi? (isteğe bağlı)')}</span>
                    <div className="flex flex-wrap gap-1.5">
                      {([[true, t('Şifresiz')], [false, t('Müşteriye şifreli')]] as const).map(([v, label]) => (
                        <button
                          key={label}
                          type="button"
                          role="radio"
                          aria-checked={publicAccess === v}
                          onClick={() => setPublicAccess(publicAccess === v ? null : v)}
                          className={`rounded-full px-3 py-1.5 text-xs font-bold ${publicAccess === v ? 'bg-night text-white' : 'bg-surface text-ink-soft ring-1 ring-line'}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    maxLength={280}
                    rows={2}
                    placeholder={t('Kısa bir yorum (isteğe bağlı)')}
                    className="mt-2 w-full resize-none rounded-2xl border-2 border-transparent bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-brand-dark"
                  />
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-xs text-ink-muted">{comment.length}/280</span>
                    <button
                      type="button"
                      onClick={send}
                      disabled={sending}
                      className="flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2.5 text-sm font-extrabold text-onbrand transition hover:bg-brand-dark active:scale-95 disabled:opacity-60"
                    >
                      <Send size={15} /> {mine ? t('Oyumu Güncelle') : t('Puanı Gönder')}
                    </button>
                  </div>
                </>
              )}
            </section>

            {/* Değerlendirme sonrası sayfa içi teşekkür + web reklamı (açılır pencerede reklam yok: AdSense kuralı) */}
            {thanked && (
              <div className="mt-3 space-y-2" role="status">
                <p className="rounded-2xl bg-green-100 px-4 py-3 text-sm font-bold text-green-800">{t('Teşekkürler! Değerlendirmen herkese yardımcı oluyor.')}</p>
                <AdSlot slot={AD_SLOTS.thanks} height={250} />
              </div>
            )}

            <section className="mt-6">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
                <MessageSquareText size={16} /> {t('Son yorumlar')}
                <span className="text-xs font-semibold text-ink-muted">({reviews.length})</span>
              </h3>
              {reviews.length === 0 ? (
                <p className="mt-2 text-sm text-ink-muted">{t('Henüz yorum yok.')}</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {reviews.map((r) => (
                    <li key={r.userId} className="rounded-2xl bg-card p-3">
                      <div className="flex items-center gap-2.5">
                        <button type="button" onClick={() => onOpenUser(r.userId)} aria-label={`${r.displayName} profili`} className="shrink-0">
                          <Avatar name={r.displayName} url={r.avatarUrl} size={34} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <button type="button" onClick={() => onOpenUser(r.userId)} className="block truncate text-left text-sm font-bold text-ink hover:underline">
                            {r.displayName}
                          </button>
                          <span className="text-xs text-ink-muted">{relTime(r.updatedAt)}</span>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                        <span className="flex items-center gap-1">{t('Temizlik')}{' '}<StarRating value={r.cleanliness} size={10} /></span>
                        <span className="flex items-center gap-1">{t('Konfor')}{' '}<StarRating value={r.comfort} size={10} /></span>
                        <span>{voteFeeLabel(r)}</span>
                      </div>
                      <p className="mt-1.5 text-sm text-ink">{r.comment}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Wikimedia Commons fotoğrafı: yazar + lisans atfı (CC BY / BY-SA lisanslarının şartı) */
function PhotoCreditLine({ credit }: { credit: PhotoCredit }) {
  const sourceName = credit.source === 'mapillary' ? 'Mapillary' : 'Wikimedia Commons';
  return (
    <p className="absolute inset-x-0 top-0 truncate bg-gradient-to-b from-black/60 to-transparent pb-5 pl-3 pr-28 pt-1.5 text-xs font-medium text-white/90">
      {t('Fotoğraf:')}{' '}
      <a href={credit.page} target="_blank" rel="noopener noreferrer" className="underline">
        {credit.author || sourceName}
      </a>
      {' · '}
      {credit.licenseUrl ? (
        <a href={credit.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline">{credit.license}</a>
      ) : (
        credit.license
      )}
      {` · ${sourceName}`}
    </p>
  );
}
