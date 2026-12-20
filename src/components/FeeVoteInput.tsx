import type { Fee } from '../types';
import { t } from '../lib/i18n';

interface Props {
  fee: Fee | null;
  price: string;
  onChange: (fee: Fee, price: string) => void;
}

const OPTIONS: { fee: Fee; label: string; tone: string }[] = [
  { fee: 'free', label: t('Ücretsiz'), tone: 'bg-green-600 text-white' },
  { fee: 'paid', label: t('Ücretli (₺)'), tone: 'bg-brand text-onbrand' },
  { fee: 'customers', label: t('Müşterilere'), tone: 'bg-sky-700 text-white' },
];

/** Puanlamanın altında: Ücretsiz / Ücretli / Müşterilere açık; Ücretli seçilince tutar alanı */
export default function FeeVoteInput({ fee, price, onChange }: Props) {
  const btn = (active: boolean, tone: string) =>
    `rounded-xl px-1 py-2.5 text-sm font-bold transition ${active ? `${tone} shadow-sm` : 'text-ink-muted hover:text-ink'}`;
  return (
    <div>
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-card p-1" role="radiogroup" aria-label={t('Ücret durumu')}>
        {OPTIONS.map((o) => (
          <button key={o.fee} type="button" role="radio" aria-checked={fee === o.fee} onClick={() => onChange(o.fee, price)} className={btn(fee === o.fee, o.tone)}>
            {o.label}
          </button>
        ))}
      </div>
      {fee === 'customers' && <p className="mt-1.5 px-1 text-xs font-medium text-ink-soft">{t('Ücret yok ama bir şey almanız ya da müşteri olmanız gerekiyor.')}</p>}
      {fee === 'paid' && (
        <label className="mt-2 block">
          <span className="mb-1 block text-xs font-bold text-ink-soft">{t('Ücret Tutarı (₺)')}</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={1000}
            step={0.5}
            value={price}
            onChange={(e) => onChange('paid', e.target.value)}
            placeholder={t('örn. 10')}
            className="w-full rounded-2xl border-2 border-line bg-surface px-4 py-2.5 text-[15px] font-medium text-ink outline-none focus:border-brand-dark"
          />
        </label>
      )}
    </div>
  );
}

/** Formdaki tutar metnini API değerine çevirir; boş → null */
export function parsePrice(price: string): number | null {
  const n = Number(price.replace(',', '.'));
  return price.trim() === '' || Number.isNaN(n) ? null : n;
}
