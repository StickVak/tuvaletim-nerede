/**
 * Düzenleme formunda yalnızca değişen alanlar (PATCH gövdesi). Formda gösterilen ama hesaplanmış değerler
 * (ör. kullanıcı oylarının çoğunluğundan gelen erişim) yönetici değiştirmedikçe mekan kaydına yazılmaz.
 * groups: biri değişince hepsi gönderilen alanlar (ör. il + ilçe; sunucu ilçeyi ilinden doğrular).
 */
export function changedFields<T extends object>(initial: T, form: T, groups: readonly (readonly (keyof T)[])[] = []): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(form) as (keyof T)[]) {
    if (JSON.stringify(form[k]) !== JSON.stringify(initial[k])) out[k] = form[k];
  }
  for (const group of groups) {
    if (group.some((k) => k in out)) for (const k of group) out[k] = form[k];
  }
  return out;
}
