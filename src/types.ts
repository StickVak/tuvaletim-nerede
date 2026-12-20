/** Mekan türleri — liste ve sıra src/data/categories.json'da (tek kaynak; categories.test.ts eşleşmeyi denetler) */
export type ToiletCategory = 'avm' | 'kafe' | 'restoran' | 'belediye' | 'cami' | 'park' | 'diger';

export interface LatLng {
  lat: number;
  lng: number;
}

/** Oylardan sunucuda hesaplanır (server/stats.js) */
export interface PlaceStats {
  voteCount: number;
  cleanliness: number;
  comfort: number;
  rating: number;
  /** Ücretsiz değil (ücretli ya da yalnızca müşterilere) */
  isPaid: boolean;
  /** Üçlü ücret durumu; eski önbellekte olmayabilir (feeOf ile okunur) */
  fee?: Fee;
  /** Oy yok: ücret mekan türünden tahmin edildi */
  feeEstimated?: boolean;
  avgPrice: number | null;
}

/** Ücretsiz · Ücretli (₺) · Müşterilere açık (bir şey almak gerekir) */
export type Fee = 'free' | 'paid' | 'customers';

export type ToiletType = 'alafranga' | 'alaturka' | 'ikisi';

/** Son 3 saatteki kullanıcı bildirimleri (server/status.js) */
export interface PlaceStatus {
  /** En az 2 farklı kullanıcı "kapalı" bildirdi */
  closed: boolean;
  closedReports: number;
  noSupplies: number;
  crowded: number;
}

export type ReportType = 'closed' | 'no_supplies' | 'crowded' | 'open';

export interface Vote {
  cleanliness: number;
  comfort: number;
  isPaid: boolean;
  fee?: Fee;
  priceAmount: number | null;
  comment: string | null;
  toiletType?: ToiletType | null;
  /** Oy verenin cevabı: true şifresiz, false müşteriye şifreli, null belirtmedi */
  publicAccess?: boolean | null;
}

export interface PhotoCredit {
  author: string | null;
  license: string;
  licenseUrl: string | null;
  /** Commons dosya sayfası ya da Mapillary görsel sayfası */
  page: string;
  /** Fotoğrafın kaynağı (yoksa Wikimedia Commons) */
  source?: 'commons' | 'mapillary';
}

export interface Place extends LatLng {
  id: string;
  name: string;
  category: ToiletCategory;
  /** İl (src/data/turkiye.json yazımı); eski serbest metin ilçeli kayıtlarda null olabilir */
  province: string | null;
  district: string | null;
  address: string | null;
  /** Fotoğraf /api/places/:id/photo adresinden yüklenir */
  hasPhoto: boolean;
  /** Fotoğraf Wikimedia Commons'tan (OSM mekanı) geliyorsa yazar ve lisans — gösterilmesi zorunlu */
  photoCredit?: PhotoCredit | null;
  hours: string | null;
  accessible: boolean;
  babyChanging: boolean;
  /** Oy çoğunluğu, yoksa OSM toilets:position */
  toiletType: ToiletType | null;
  /** Şifresiz / herkese açık (true), müşteriye şifreli (false), bilinmiyor (null) — kullanıcı oylarından */
  publicAccess: boolean | null;
  /** osm: OpenStreetMap'ten içe aktarılan cami/AVM */
  source: 'seed' | 'user' | 'admin' | 'osm';
  createdAt: string;
  /** Yönetici onaylı kalıcı kapalı (yalnızca yönetim API'sinde dolu) */
  closedAt?: string | null;
  stats: PlaceStats;
  status: PlaceStatus;
  isFavorite: boolean;
  /** Giriş yapan kullanıcının bu mekana verdiği oy */
  myVote: Vote | null;
}

/** Konum bilinmiyorsa distance null */
export interface PlaceView extends Place {
  distance: number | null;
}

export interface User {
  id: number;
  username: string;
  role: 'user';
  displayName: string;
  avatarUrl: string | null;
}

/** GET /api/users/:id — herkese açık profil */
export interface PublicProfile {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  createdAt: string;
  stats: { votes: number; comments: number; placesAdded: number };
  reviews: (Vote & { placeId: string; placeName: string; updatedAt: string })[];
}

/** GET /api/profile — kendi profilim */
export interface MyProfile {
  /** hasPassword=false: yalnızca Google ile açılmış hesap (şifre kodla belirlenir) */
  user: User & { bio: string; createdAt: string; hasPassword?: boolean };
  stats: { votes: number; comments: number; placesAdded: number; pending: number; favorites: number; contributions: number };
  activity: {
    kind: 'vote' | 'report' | 'favorite' | 'place' | 'pending';
    placeId: string;
    placeName: string;
    at: string;
    cleanliness?: number;
    comfort?: number;
    comment?: string | null;
    reportType?: ReportType;
  }[];
}

/** POST /api/pending gövdesi */
export interface PlaceDraft extends LatLng {
  name: string;
  category: ToiletCategory;
  province: string;
  district: string;
  address?: string;
  /** Dış mekan (giriş / bina cephesi) fotoğrafı — zorunlu, data URL */
  photo: string;
  hours?: string;
  accessible: boolean;
  babyChanging: boolean;
  vote: Vote;
}

export type SortMode = 'distance' | 'cleanliness' | 'cheapest' | 'popular';

export type FilterChip = 'free' | 'accessible' | 'baby' | 'open' | 'public' | 'alafranga' | 'alaturka' | 'favorites';

export interface Filters {
  sort: SortMode;
  chips: FilterChip[];
  /** Mekan türü filtresi (boş = hepsi). Eski kayıtlı filtrelerde yok olabilir. */
  category?: string;
  /** İl / ilçe filtresi (boş = hepsi). Eski kayıtlı filtrelerde yok olabilir. */
  province?: string;
  district?: string;
}

/** Uygulama içi yaya rotası (Acil ya da Yol Tarifi) */
export interface RouteState {
  placeId: string;
  /** emergency: Acil kartı gösterilir · navigate: rota bilgi kartı */
  mode: 'emergency' | 'navigate';
  points: LatLng[];
  /** Rota servisi yanıt vermedi → kesikli kuş uçuşu çizgi */
  approximate: boolean;
  /** metre */
  distance: number;
  /** saniye */
  duration: number;
  /** Sokak rotası hâlâ hesaplanıyor */
  loading: boolean;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'error';
}
