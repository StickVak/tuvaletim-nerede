import { DEFAULT_FEE, FEES, feeName } from './fee.js';

const avg = (nums) => nums.reduce((s, n) => s + n, 0) / nums.length;
const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Oylardan puan ve ücret durumunu hesaplar.
 * Ücret durumu oyların çoğunluğudur (ücretsiz / ücretli / müşterilere). Oy yoksa tür varsayılanı kullanılır ve
 * feeEstimated: true olur. Eşitlikte tür varsayılanı eşitler arasındaysa o, değilse ücretli (temkinli) seçilir.
 * isPaid: ücretsiz değil (ücretli ya da müşterilere) — "Ücretsiz" filtresi ve ACİL seçimi bunu kullanır.
 */
export function computeStats(category, votes) {
  const fallback = DEFAULT_FEE[category] ?? 'paid';
  const count = { free: 0, paid: 0, customers: 0 };
  for (const v of votes) count[feeName(v.is_paid)] += 1;
  let fee = fallback;
  if (votes.length) {
    const top = Math.max(...Object.values(count));
    const tied = FEES.filter((f) => count[f] === top);
    fee = tied.length === 1 ? tied[0] : tied.includes(fallback) ? fallback : tied.includes('paid') ? 'paid' : tied[0];
  }
  const prices = votes.filter((v) => feeName(v.is_paid) === 'paid').map((v) => v.price_amount).filter((p) => p > 0);
  const cleanliness = votes.length ? avg(votes.map((v) => v.cleanliness)) : 0;
  const comfort = votes.length ? avg(votes.map((v) => v.comfort)) : 0;
  return {
    voteCount: votes.length,
    cleanliness,
    comfort,
    rating: votes.length ? (cleanliness + comfort) / 2 : 0,
    isPaid: fee !== 'free',
    fee,
    feeEstimated: votes.length === 0,
    avgPrice: fee === 'paid' && prices.length ? round1(avg(prices)) : null,
  };
}
