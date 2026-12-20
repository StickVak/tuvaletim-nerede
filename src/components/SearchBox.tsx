import { Search, X } from 'lucide-react';
import { t } from '../lib/i18n';

/** Arama kutusu: odaklanınca sarı çerçeve parlar, simge renklenir (onFocus: mobilde panel tam açılır) */
export default function SearchBox({ value, onChange, onFocus }: { value: string; onChange: (v: string) => void; onFocus?: () => void }) {
  return (
    <label
      className="group flex items-center gap-2 rounded-2xl bg-card px-3.5 py-2.5 ring-brand-dark transition-[box-shadow,background-color] duration-300 focus-within:bg-surface focus-within:shadow-[0_0_0_5px_rgba(255,214,10,0.28)] focus-within:ring-2"
      data-no-drag
    >
      <Search size={17} className="shrink-0 text-ink-muted transition-[color,transform] duration-300 group-focus-within:scale-110 group-focus-within:text-brand-dark" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        placeholder={t('Mekan, ilçe veya şehir ara')}
        className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none placeholder:text-ink-muted"
        aria-label={t('Mekan ara')}
      />
      {value && (
        <button type="button" onClick={() => onChange('')} aria-label={t('Aramayı temizle')} className="animate-fade-in rounded-full p-0.5 text-ink-muted hover:bg-line">
          <X size={15} />
        </button>
      )}
    </label>
  );
}
