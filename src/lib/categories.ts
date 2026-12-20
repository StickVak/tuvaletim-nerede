import { Coffee, Landmark, MapPin, MoonStar, ShoppingBag, Trees, UtensilsCrossed, type LucideIcon } from 'lucide-react';
import type { Fee, Place, PlaceStats, ToiletCategory } from '../types';
import list from '../data/categories.json' with { type: 'json' };
import { locale, t } from './i18n.ts';

/** Türlerin listesi, sırası ve etiketi tek kaynaktan (src/data/categories.json; sunucu da aynı dosyayı okur) */
export const CATEGORY_ORDER = list.map((c) => c.id) as ToiletCategory[];

/**
 * Yalnızca istemcide (her tür için zorunlu — tip denetimi eksiği yakalar):
 * icon · from/to: temsili görsel renkleri · pin: haritadaki pin rengi · pinInk: pinin beyaz dairesindeki simge rengi
 */
interface CategoryStyle {
  icon: LucideIcon;
  from: string;
  to: string;
  pin: string;
  pinInk: string;
}
const STYLE: Record<ToiletCategory, CategoryStyle> = {
  avm: { icon: ShoppingBag, from: '#FFE566', to: '#FFC300', pin: '#FFD60A', pinInk: '#1A1A1A' },
  kafe: { icon: Coffee, from: '#F7DDBF', to: '#D4A373', pin: '#A0673A', pinInk: '#7A4B26' },
  restoran: { icon: UtensilsCrossed, from: '#FFD9C7', to: '#F08A5D', pin: '#F97316', pinInk: '#C2410C' },
  belediye: { icon: Landmark, from: '#CFE3FF', to: '#6FA8F7', pin: '#3B82F6', pinInk: '#1D4ED8' },
  cami: { icon: MoonStar, from: '#CDEFE6', to: '#3FAE93', pin: '#0D9488', pinInk: '#0F766E' },
  park: { icon: Trees, from: '#C9F5D6', to: '#5AD27F', pin: '#22C55E', pinInk: '#15803D' },
  diger: { icon: MapPin, from: '#ECEDEF', to: '#A9AEB6', pin: '#64748B', pinInk: '#475569' },
};

export const CATEGORIES = Object.fromEntries(list.map((c) => [c.id, { label: t(c.label), ...STYLE[c.id as ToiletCategory] }])) as Record<
  ToiletCategory,
  { label: string } & CategoryStyle
>;

export const isCategory = (v: unknown): v is ToiletCategory => typeof v === 'string' && (CATEGORY_ORDER as string[]).includes(v);

/** Üçlü ücret durumu; eski önbellekteki kayıtlarda isPaid'den */
export const feeOf = (s: Pick<PlaceStats, 'isPaid' | 'fee'>): Fee => s.fee ?? (s.isPaid ? 'paid' : 'free');

export const FEE_LABELS: Record<Fee, string> = { free: t('Ücretsiz'), paid: t('Ücretli'), customers: t('Müşterilere') };

/** `Ücretsiz`, `Müşterilere`, `Ücretli` ya da `Ücretli • Ort. 12,5 ₺` (tahmini olduğu ayrıca gösterilir) */
export function feeLabel(stats: Pick<PlaceStats, 'isPaid' | 'avgPrice' | 'fee'>): string {
  const fee = feeOf(stats);
  if (fee !== 'paid' || stats.avgPrice == null) return FEE_LABELS[fee];
  return t('Ücretli • Ort. {v0} ₺', { v0: stats.avgPrice.toLocaleString(locale, { maximumFractionDigits: 1 }) });
}

/** Oy listesindeki tek oyun ücret metni */
export function voteFeeLabel(v: { isPaid: boolean; fee?: Fee; priceAmount: number | null }): string {
  const fee = v.fee ?? (v.isPaid ? 'paid' : 'free');
  if (fee === 'paid' && v.priceAmount) return t('Ücretli · {v0} ₺', { v0: v.priceAmount.toLocaleString(locale) });
  return fee === 'customers' ? t('Müşterilere açık') : FEE_LABELS[fee];
}

const cache = new Map<string, string>();

/** API'siz, her zaman çalışan temsili görsel (SVG data URI). */
export function placeholderPhoto(category: ToiletCategory, variant = 0): string {
  const key = `${category}-${variant % 3}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = CATEGORIES[category];
  const cx = 520 - (variant % 3) * 60;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.from}"/><stop offset="1" stop-color="${c.to}"/></linearGradient></defs>
<rect width="640" height="400" fill="url(#g)"/>
<circle cx="${cx}" cy="70" r="150" fill="#fff" opacity=".18"/>
<circle cx="90" cy="380" r="130" fill="#fff" opacity=".14"/>
<rect x="245" y="95" width="150" height="150" rx="34" fill="#fff" opacity=".95"/>
<text x="320" y="192" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="62" font-weight="800" fill="#1A1A1A">WC</text>
<text x="320" y="315" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="28" font-weight="700" letter-spacing="6" fill="#1A1A1A" opacity=".72">${c.label.toLocaleUpperCase('tr-TR')}</text>
</svg>`;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  cache.set(key, uri);
  return uri;
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Mekanın fotoğrafı; yoksa kategoriye göre temsili görsel */
/** size 'thumb': liste küçük resmi (Wikimedia Commons fotoğraflarında küçük boyut istenir) */
export function placePhoto(p: Pick<Place, 'category' | 'name'> & { id?: string; hasPhoto?: boolean; photo?: string | null }, size?: 'thumb'): string {
  if (p.photo) return p.photo;
  if (p.hasPhoto && p.id) return `/api/places/${encodeURIComponent(p.id)}/photo${size ? `?size=${size}` : ''}`;
  return placeholderPhoto(p.category, hash(p.name));
}
