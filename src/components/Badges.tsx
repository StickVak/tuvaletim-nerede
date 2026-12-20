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
  const cls = size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-xs';
  const fee = feeOf(stats);
  const title = stats.feeEstimated ? `${FEE_HINT[fee]} (tahmini: mekan türüne göre, henüz oy yok)` : FEE_HINT[fee];
  return (
    <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full font-bold ${FEE_TONE[fee]} ${cls}`}>
      {feeLabel(stats)}
      {stats.feeEstimated && <span className="font-semibold opacity-75">· tahmini</span>}
    </span>
  );
}

/** Renkli özellik rozetleri: engelli erişimi, bebek bakımı */
export function FeatureIcons({ place }: { place: Pick<Place, 'accessible' | 'babyChanging'> }) {
  if (!place.accessible && !place.babyChanging) return null;
  return (
    <span className="inline-flex items-center gap-1">
      {place.accessible && (
        <span className="inline-flex items-center rounded-full bg-blue-100 px-1.5 py-0.5 text-blue-800" title="Engelli erişimi">
          <Accessibility size={13} aria-hidden="true" />
          <span className="sr-only">Engelli erişimi</span>
        </span>
      )}
      {place.babyChanging && (
        <span className="inline-flex items-center rounded-full bg-pink-100 px-1.5 py-0.5 text-pink-800" title="Bebek bakım ünitesi">
          <Baby size={13} aria-hidden="true" />
          <span className="sr-only">Bebek bakım ünitesi</span>
        </span>
      )}
    </span>
  );
}

/** `4,3 (12 oy)`; oy yoksa hiçbir şey (boş "0 oy" satırı gösterilmez) */
export function RatingText({ stats }: { stats: PlaceStats }) {
  if (!stats.voteCount) return null;
  return (
    <span className="text-xs font-bold text-ink">
      {stats.rating.toFixed(1).replace('.', ',')} <span className="font-medium text-ink-muted">({stats.voteCount} oy)</span>
    </span>
  );
}
