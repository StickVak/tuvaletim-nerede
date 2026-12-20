import { locale, t } from './i18n.ts';
/** "az önce", "5 dk önce", "3 gün önce" ya da tarih */
export function relTime(iso: string): string {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return t('az önce');
  if (m < 60) return t('{m} dk önce', { m });
  const h = Math.round(m / 60);
  if (h < 24) return t('{h} sa önce', { h });
  const d = Math.round(h / 24);
  return d < 30 ? t('{d} gün önce', { d }) : new Date(iso).toLocaleDateString(locale);
}

/** "Kasım 2026" */
export const joinedLabel = (iso: string) => new Date(iso).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
