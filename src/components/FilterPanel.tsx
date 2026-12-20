import { ArrowDownWideNarrow, Check, ChevronDown, Heart } from 'lucide-react';
import type { FilterChip, Filters, SortMode } from '../types';
import { CHIP_LABELS, SORT_LABELS } from '../lib/filters';
import LocationSelect from './LocationSelect';
import { CATEGORIES, CATEGORY_ORDER } from '../lib/categories';
import { t } from '../lib/i18n';

export function Toggle({ on, tone = 'green' }: { on: boolean; tone?: 'green' | 'ink' }) {
  return (
    <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? (tone === 'green' ? 'bg-green-500' : 'bg-ink') : 'bg-ink-muted/40'}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </span>
  );
}

const NEED_CHIPS: FilterChip[] = ['free', 'accessible', 'baby', 'open'];
const MORE_CHIPS: FilterChip[] = ['public', 'alafranga', 'alaturka'];

function Chip({ chip, on, onToggle }: { chip: FilterChip; on: boolean; onToggle: (c: FilterChip) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onToggle(chip)}
      className={`flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
        on ? 'bg-brand text-onbrand' : 'bg-card text-ink-soft ring-1 ring-line hover:text-ink'
      }`}
    >
      {on && <Check size={12} strokeWidth={3} />}
      {CHIP_LABELS[chip]}
    </button>
  );
}

export default function FilterPanel({ filters, onChange, compact }: { filters: Filters; onChange: (f: Filters) => void; compact?: boolean }) {
  const toggle = (c: FilterChip) =>
    onChange({ ...filters, chips: filters.chips.includes(c) ? filters.chips.filter((x) => x !== c) : [...filters.chips, c] });
  // "Daha fazla" bölümünde seçili bir şey varsa açık başlar
  const moreActive = Boolean(filters.category || filters.province) || MORE_CHIPS.some((c) => filters.chips.includes(c));
  return (
    <div>
      <label className="flex items-center gap-2 rounded-2xl bg-card px-3 py-2 text-sm font-semibold text-ink">
        <ArrowDownWideNarrow size={16} className="shrink-0 text-ink-muted" />
        <span className="sr-only">{t('Sıralama')}</span>
        <select
          value={filters.sort}
          onChange={(e) => onChange({ ...filters, sort: e.target.value as SortMode })}
          aria-label={t('Sıralama')}
          className="w-full cursor-pointer bg-transparent font-bold text-ink outline-none"
        >
          {(Object.keys(SORT_LABELS) as SortMode[]).map((s) => (
            <option key={s} value={s} className="bg-surface text-ink">
              {SORT_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      {/* İhtiyaç: en sık kullanılan filtreler önde */}
      <div className={`mt-2 flex flex-wrap gap-1.5 ${compact ? '' : 'px-0.5'}`} role="group" aria-label={t('İhtiyaç')}>
        {NEED_CHIPS.map((c) => (
          <Chip key={c} chip={c} on={filters.chips.includes(c)} onToggle={toggle} />
        ))}
      </div>
      <details className="group mt-2" open={moreActive || undefined}>
        <summary className="flex cursor-pointer list-none items-center gap-1 px-1 py-1 text-xs font-bold text-ink-soft hover:text-ink [&::-webkit-details-marker]:hidden">
          <ChevronDown size={14} className="transition group-open:rotate-180" aria-hidden="true" /> {t('Daha fazla: tür, bölge, tuvalet tipi')}
        </summary>
      <label className="mt-1 flex items-center gap-2 rounded-2xl bg-card px-3 py-2 text-sm font-semibold text-ink">
        <span className="sr-only">{t('Mekan türü')}</span>
        <select
          value={filters.category ?? ''}
          onChange={(e) => onChange({ ...filters, category: e.target.value })}
          aria-label={t('Mekan türü')}
          className="w-full cursor-pointer bg-transparent font-bold text-ink outline-none"
        >
          <option value="" className="bg-surface text-ink">{t('Tüm mekan türleri')}</option>
          {CATEGORY_ORDER.map((c) => (
            <option key={c} value={c} className="bg-surface text-ink">
              {CATEGORIES[c].label}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-2 flex flex-wrap gap-x-2.5 gap-y-1 px-1" role="group" aria-label={t('Pin renkleri')}>
        {CATEGORY_ORDER.map((c) => {
          const on = filters.category === c;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              title={`${CATEGORIES[c].label} — haritada bu renkte`}
              onClick={() => onChange({ ...filters, category: on ? '' : c })}
              className={`flex items-center gap-1 text-xs font-semibold ${on ? 'text-ink underline underline-offset-2' : 'text-ink-muted hover:text-ink'}`}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: CATEGORIES[c].pin }} />
              {CATEGORIES[c].label}
            </button>
          );
        })}
      </div>
      <div className="mt-2">
        <LocationSelect
          mode="filter"
          province={filters.province ?? ''}
          district={filters.district ?? ''}
          onChange={(v) => onChange({ ...filters, ...v })}
          className="w-full cursor-pointer rounded-2xl bg-card px-3 py-2 text-sm font-bold text-ink outline-none disabled:cursor-not-allowed disabled:text-ink-muted"
        />
      </div>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t('Tuvalet tipi ve giriş')}>
          {MORE_CHIPS.map((c) => (
            <Chip key={c} chip={c} on={filters.chips.includes(c)} onToggle={toggle} />
          ))}
        </div>
      </details>
      {/* Favoriler bir filtre değil, ayrı bir görünüm */}
      <button
        type="button"
        aria-pressed={filters.chips.includes('favorites')}
        onClick={() => toggle('favorites')}
        className={`mt-2 flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-sm font-bold transition ${
          filters.chips.includes('favorites') ? 'bg-ink text-surface' : 'bg-card text-ink hover:bg-line/60'
        }`}
      >
        <Heart size={15} className="text-red-500" fill={filters.chips.includes('favorites') ? 'currentColor' : 'none'} aria-hidden="true" />
        {t('Yalnızca favorilerim')}
      </button>
      {filters.chips.includes('accessible') && (
        <p className="mt-2 px-1 text-xs font-medium text-ink-soft" role="note">
          {t('Engelli erişimi bilgisi henüz az yerde var. Bildiğiniz bir yeri eklerken ya da puanlarken işaretleyin.')}
        </p>
      )}
      {filters.chips.includes('open') && (
        <p className="mt-2 px-1 text-xs font-medium text-ink-soft" role="note">
          {t('Çalışma saati yalnızca az sayıda yerde biliniyor; bu filtre saati bilinmeyen yerleri gizler.')}
        </p>
      )}
      {(filters.chips.length > 0 || filters.province || filters.category) && (
        <button type="button" onClick={() => onChange({ ...filters, chips: [], category: '', province: '', district: '' })} className="mt-2 text-xs font-bold text-ink-muted hover:text-ink">
          {t('Filtreleri temizle (')}{filters.chips.length + (filters.category ? 1 : 0) + (filters.province ? 1 : 0) + (filters.district ? 1 : 0)})
        </button>
      )}
    </div>
  );
}
