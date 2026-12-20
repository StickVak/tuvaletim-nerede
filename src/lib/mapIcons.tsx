import L from 'leaflet';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ToiletCategory } from '../types';

type FeeType = 'free' | 'paid';
import { CATEGORIES } from './categories';
import { t } from './i18n.ts';

export type PinState = 'normal' | 'selected' | 'emergency' | 'new';
const iconCache = new Map<string, L.DivIcon>();

export function toiletIcon(category: ToiletCategory, fee: FeeType, state: PinState, closed = false, onRoute = false) {
  const key = `${category}-${fee}-${state}-${closed}-${onRoute}`;
  const cached = iconCache.get(key);
  if (cached) return cached;
  const { icon: Icon, pin, pinInk } = CATEGORIES[category];
  const svg = renderToStaticMarkup(<Icon strokeWidth={2.6} />);
  // Kapalı bildirimi "Ücretsiz" rozetinden önceliklidir
  const badge =
    state === 'new'
      ? ''
      : closed
        ? `<span class="tn-pin-free tn-pin-closed">${t('Kapalı')}</span>`
        : onRoute
          ? `<span class="tn-pin-free tn-pin-route">${t('Yolda')}</span>`
        : fee === 'free'
          ? `<span class="tn-pin-free">${t('Ücretsiz')}</span>`
          : '';
  // Pin rengi mekan türüne göre (CSS değişkeni; seçili/acil/yeni durumları kendi rengini kullanır)
  const html = `<div class="tn-pin tn-cat-${category} ${state !== 'normal' ? `is-${state}` : ''} ${closed ? 'is-closed' : ''} ${onRoute ? 'is-on-route' : ''}" style="--pin:${pin};--pin-ink:${pinInk}">
    <span class="tn-pin-shadow"></span>
    <div class="tn-pin-body"><div class="tn-pin-inner">${svg}</div></div>
    ${badge}
  </div>`;
  const icon = L.divIcon({ html, className: '', iconSize: [44, 54], iconAnchor: [22, 52] });
  iconCache.set(key, icon);
  return icon;
}

export const userIcon = L.divIcon({
  html: '<div class="tn-user"><span class="tn-user-pulse"></span><span class="tn-user-dot"></span></div>',
  className: '',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

