/**
 * Ücret durumu üçlüdür: ücretsiz, ücretli (₺) ya da yalnızca müşterilere açık (bir şey almak gerekir).
 * Veritabanında votes.is_paid / pending_places.is_paid sütununda kodlanır: 0 ücretsiz, 1 ücretli, 2 müşterilere.
 * Eski istemciler yalnızca isPaid (boolean) gönderir; o da desteklenir.
 */
export const FEES = ['free', 'paid', 'customers'];
export const FEE_CODE = { free: 0, paid: 1, customers: 2 };

/** Sütun değeri → 'free' | 'paid' | 'customers' */
export const feeName = (code) => (Number(code) === 2 ? 'customers' : code ? 'paid' : 'free');

/** Oy yokken tür varsayılanı (kartta "tahmini" diye işaretlenir) */
export const DEFAULT_FEE = { avm: 'free', cami: 'free', kafe: 'customers', restoran: 'customers', belediye: 'paid', park: 'paid', diger: 'paid' };

/** İstek gövdesinden ücret: fee ('free'|'paid'|'customers') ya da eski isPaid (boolean); geçersizse null */
export function feeFromBody(body) {
  if (body?.fee !== undefined && body.fee !== null) return FEES.includes(body.fee) ? body.fee : null;
  if (typeof body?.isPaid === 'boolean') return body.isPaid ? 'paid' : 'free';
  return null;
}
