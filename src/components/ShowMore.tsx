import { useEffect, useState } from 'react';
import { locale, t } from '../lib/i18n';

/**
 * Uzun listelerde (on binlerce OSM camisi/AVM'si) yalnızca ilk `step` öğeyi çizer; "Daha fazla göster" ile artar.
 * resetKey (arama/filtre/sıralama) değişince başa döner.
 */
export function useListLimit<T>(items: T[], resetKey: unknown, step = 50) {
  const [limit, setLimit] = useState(step);
  useEffect(() => setLimit(step), [resetKey, step]);
  return { visible: items.length > limit ? items.slice(0, limit) : items, more: () => setLimit((n) => n + step), hidden: Math.max(0, items.length - limit) };
}

export default function ShowMore({ hidden, onMore }: { hidden: number; onMore: () => void }) {
  if (!hidden) return null;
  return (
    <button type="button" onClick={onMore} className="mt-2.5 w-full rounded-2xl bg-card py-3 text-sm font-bold text-ink-soft ring-1 ring-line hover:text-ink">
      {t('Daha fazla göster (')}{hidden.toLocaleString(locale)} {t('mekan daha)')}
    </button>
  );
}
