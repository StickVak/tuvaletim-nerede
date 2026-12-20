import { Accessibility, Baby } from 'lucide-react';
import type { Place, PlaceStats } from '../types';
import { feeLabel, feeOf } from '../lib/categories';

const FEE_TONE = { free: 'bg-green-100 text-green-800', paid: 'bg-brand-soft text-ink', customers: 'bg-sky-100 text-sky-900' } as const;
const FEE_HINT = {
  free: 'Ücretsiz',
  paid: 'Ücretli',
  customers: 'Müşterilere açık: genelde bir şey almanız gerekir',
} as const;

/** Ücret rozeti; oy yoksa (tür tahmini) "tahmini" eki ve açıklama */
export function PriceBadge({ stats, size = 'sm' }: { stats: Pick<PlaceStats, 'isPaid' | 'avgPrice' | 'fee' | 'feeEstimated'>; size?: 'sm' | 'md' }) {
  const cls = size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[11px]';
  const fee = feeOf(stats);
  const title = stats.feeEstimated ? `${FEE_HINT[fee]} (tahmini: mekan türüne göre, henüz oy yok)` : FEE_HINT[fee];
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full font-bold ${FEE_TONE[fee]} ${cls}`}>
      {feeLabel(stats)}
      {stats.feeEstimated && <span className="font-semibold opacity-75">· tahmini</span>}
    </span>
  );
}

export function FeatureIcons({ place }: { place: Pick<Place, 'accessible' | 'babyChanging'> }) {
  if (!place.accessible && !place.babyChanging) return null;
  return (
    <span className="inline-flex items-center gap-1 text-ink-muted">
      {place.accessible && <Accessibility size={13} aria-label="Engelli erişimi" />}
      {place.babyChanging && <Baby size={13} aria-label="Bebek bakım ünitesi" />}
    </span>
  );
}

/** `4,3 (12 oy)` ya da `Henüz puanlanmadı` */
export function RatingText({ stats }: { stats: PlaceStats }) {
  if (!stats.voteCount) return <span className="text-xs font-medium text-ink-muted">Henüz puanlanmadı · 0 oy</span>;
  return (
    <span className="text-xs font-bold text-ink">
      {stats.rating.toFixed(1).replace('.', ',')} <span className="font-medium text-ink-muted">({stats.voteCount} oy)</span>
    </span>
  );
}
