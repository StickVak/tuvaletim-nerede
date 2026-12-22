import { Fragment, type ReactNode } from 'react';
import { ChevronDown, MapPin, Settings as SettingsIcon, Siren } from 'lucide-react';
import type { Filters, PlaceView } from '../types';
import ToiletListItem from './ToiletListItem';
import SearchBox from './SearchBox';
import AccountButton from './AccountButton';
import FilterPanel from './FilterPanel';
import ShowMore, { useListLimit } from './ShowMore';
import { locale, t } from '../lib/i18n';
import AdSlot from './AdSlot';
import { AD_SLOTS, listAdAfter } from '../lib/webAds';

interface Props {
  places: PlaceView[];
  filters: Filters;
  onFiltersChange: (f: Filters) => void;
  query: string;
  onQueryChange: (q: string) => void;
  selectedId: string | null;
  hasLocation: boolean;
  /** Listenin üstünde gösterilecek not (konum yokken il seçimi) */
  notice?: React.ReactNode;
  /** Çevrimdışı: son kaydedilen liste ve zamanı */
  staleLabel?: string | null;
  onSelect: (id: string) => void;
  onEmergency: () => void;
  onRoute: (id: string) => void;
  onToggleFavorite: (place: PlaceView) => void;
  onRouteIds: Set<string>;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  /** Liste boşken gösterilecek içerik (yükleniyor iskeleti, sonuç yok, yükleme hatası) */
  empty: ReactNode;
}

export default function Sidebar({
  places, notice, staleLabel, filters, onFiltersChange, query, onQueryChange, selectedId, hasLocation, onSelect, onEmergency, onRoute, onToggleFavorite, onRouteIds, onOpenProfile, onOpenSettings, empty,
}: Props) {
  const activeFilters = filters.chips.length + (filters.category ? 1 : 0) + (filters.province ? 1 : 0) + (filters.district ? 1 : 0);
  const list = useListLimit(places, `${query}|${JSON.stringify(filters)}`);
  return (
    <aside className="absolute bottom-4 left-4 top-4 z-30 flex w-[400px] flex-col overflow-hidden rounded-[28px] bg-surface shadow-float ring-1 ring-line">
      <header className="flex items-center gap-2 px-5 pb-3 pt-5">
        <div className="min-w-0 flex-1">
          <AccountButton variant="sidebar" onOpenProfile={onOpenProfile} />
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label={t('Ayarlar')}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-card text-ink transition hover:bg-line/60"
        >
          <SettingsIcon size={19} />
        </button>
      </header>

      <div className="px-5">
        <button
          type="button"
          onClick={onEmergency}
          aria-label={t('Acil: en uygun tuvaleti bul')}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-red-600 py-3 text-base font-bold text-white transition-colors hover:bg-red-700"
        >
          <Siren size={19} /> {t('Acil')}
        </button>

        <div className="mt-4">
          <SearchBox value={query} onChange={onQueryChange} />
        </div>

        {/* Masaüstünde filtreler katlanır: liste için yer kalsın */}
        <details className="group mt-3">
          <summary className="flex cursor-pointer list-none items-center justify-between rounded-2xl bg-card px-3 py-2 text-sm font-bold text-ink [&::-webkit-details-marker]:hidden">
            <span>
              {t('Filtre ve sıralama')}
              {activeFilters > 0 && <span className="ml-1.5 rounded-full bg-brand px-2 py-0.5 text-xs text-onbrand">{activeFilters}</span>}
            </span>
            <ChevronDown size={16} className="transition group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="mt-2">
            <FilterPanel filters={filters} onChange={onFiltersChange} compact />
          </div>
        </details>

        <p className="mt-4 flex items-center justify-between gap-2 pb-2 text-xs font-semibold text-ink-muted" role="status" aria-live="polite">
          <span>{staleLabel ?? `${places.length.toLocaleString(locale)} mekan listeleniyor`}</span>
          <span className="flex items-center gap-1 font-medium">
            <MapPin size={12} className={hasLocation ? 'text-blue-600' : ''} /> {hasLocation ? t('Konumunuz belirlendi') : t('Konum bekleniyor')}
          </span>
        </p>
      </div>

      <div id="tuvalet-listesi" tabIndex={-1} aria-label={t('Tuvalet listesi')} className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-5 outline-none">
        {notice}
        {places.length === 0 ? (
          empty
        ) : (
          <>
            <ul className="space-y-2.5">
              {list.visible.map((p, i) => (
                <Fragment key={p.id}>
                  <ToiletListItem place={p} active={p.id === selectedId} onSelect={onSelect} onRoute={onRoute} onToggleFavorite={onToggleFavorite} onRouteBadge={onRouteIds.has(p.id)} />
                  {listAdAfter(i + 1) && i < list.visible.length - 1 && <AdSlot as="li" slot={AD_SLOTS.list} />}
                </Fragment>
              ))}
            </ul>
            <ShowMore hidden={list.hidden} onMore={list.more} />
          </>
        )}
      </div>
    </aside>
  );
}
