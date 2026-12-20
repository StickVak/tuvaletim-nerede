import { Camera, CheckCircle2, MapPin, Star } from 'lucide-react';
import ModalShell from './ModalShell';
import { t } from '../lib/i18n';

const STEPS = [
  { icon: MapPin, title: t('Konumu işaretleyin'), text: t('Haritada tuvaletin yerini seçin.') },
  { icon: Camera, title: t('Dış fotoğraf ekleyin'), text: t('Girişin ya da tabelanın fotoğrafı yeterli.') },
  { icon: Star, title: t('Ücret ve puan verin'), text: t('Ücretsiz mi, ücretli mi, müşterilere mi; temizlik ve konfor.') },
];

/** "+" düğmesi, giriş yapılmamışken: önce ne yapılacağını gösterir, sonra girişe yönlendirir */
export default function AddIntro({ onContinue, onClose }: { onContinue: () => void; onClose: () => void }) {
  return (
    <ModalShell label={t('Tuvalet ekle')} onClose={onClose}>
      <div className="p-6 pt-7">
        <h2 className="pr-10 text-xl font-extrabold">{t('Bir tuvalet mi biliyorsunuz?')}</h2>
        <p className="mt-1 text-sm text-ink-soft">{t('Ekleme yaklaşık bir dakika sürer.')}</p>
        <ol className="mt-5 space-y-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-ink">
                <s.icon size={18} aria-hidden="true" />
              </span>
              <span className="text-sm">
                <b className="block">
                  {i + 1}. {s.title}
                </b>
                <span className="text-ink-soft">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-5 flex items-start gap-2 rounded-2xl bg-card p-3 text-sm text-ink-soft">
          <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-green-600" aria-hidden="true" />
          {t('Eklediğiniz yer incelendikten sonra haritada yayınlanır.')}
        </p>
        <button type="button" onClick={onContinue} className="mt-5 w-full rounded-2xl bg-brand py-3.5 text-base font-extrabold text-onbrand">
          {t('Giriş yapın ve başlayın')}
        </button>
        <button type="button" onClick={onClose} className="mt-2 w-full rounded-2xl py-2.5 text-sm font-bold text-ink-soft">
          {t('Şimdi değil')}
        </button>
      </div>
    </ModalShell>
  );
}
