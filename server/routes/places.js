import { createHash, randomBytes } from 'node:crypto';
import { asyncRouter } from '../async.js';
import { requireUser } from '../auth.js';
import { optionalText, placeIdParam } from '../validate.js';
import { computeStats } from '../stats.js';
import { computeStatus, REPORT_TYPES, STATUS_WINDOW_MS } from '../status.js';
import { CATEGORIES } from '../validate.js';
import { photoCredit } from '../osmPlaces.js';

import { FEE_CODE, feeFromBody, feeName } from '../fee.js';

export const TOILET_TYPES = ['alafranga', 'alaturka', 'ikisi'];

const voteJson = (v) =>
  v
    ? { cleanliness: v.cleanliness, comfort: v.comfort, isPaid: feeName(v.is_paid) === 'paid', fee: feeName(v.is_paid), priceAmount: v.price_amount, comment: v.comment, toiletType: v.toilet_type ?? null, publicAccess: v.public_access == null ? null : !!v.public_access }
    : null;

/** Oylarda belirtilen tuvalet tipinin çoğunluğu; oy yoksa OSM/başlangıç değeri */
function toiletTypeOf(base, votes) {
  const count = {};
  for (const v of votes) if (v.toilet_type) count[v.toilet_type] = (count[v.toilet_type] ?? 0) + 1;
  const ranked = Object.entries(count).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return base ?? null;
  const tied = ranked.filter(([, n]) => n === ranked[0][1]).map(([t]) => t);
  return tied.length > 1 && tied.includes(base) ? base : ranked[0][0];
}

/** İstemciye giden atıf (görsel adresi /api/places/:id/photo yönlendirmesinde kalır) */
export function creditJson(raw) {
  const c = photoCredit(raw);
  return c ? { author: c.author ?? null, license: c.license, licenseUrl: c.licenseUrl ?? null, page: c.page, source: c.source === 'mapillary' ? 'mapillary' : 'commons' } : null;
}

/**
 * Erişim (şifresiz / müşteriye şifreli): kullanıcı cevaplarının çoğunluğu; cevap yoksa ya da eşitse mekan kaydındaki
 * değer (yönetici/başvuran); o da yoksa null = bilinmiyor (türe göre tahmin yok).
 */
function publicAccessOf(base, votes) {
  let open = 0;
  let locked = 0;
  for (const v of votes) {
    if (v.public_access == null) continue;
    if (v.public_access) open++;
    else locked++;
  }
  if (open !== locked) return open > locked;
  return base == null ? null : !!base;
}

function placeJson(row, votes, reports, userId, favorite) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    province: row.province ?? null,
    district: row.district,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    hasPhoto: Boolean(row.photo_file || photoCredit(row.photo_credit)),
    /** Fotoğraf OSM/Wikimedia Commons'tan geliyorsa yazar + lisans (atıf zorunlu); kendi fotoğrafımızsa null */
    photoCredit: row.photo_file ? null : creditJson(row.photo_credit),
    hours: row.hours,
    accessible: !!row.accessible,
    babyChanging: !!row.baby_changing,
    toiletType: toiletTypeOf(row.toilet_type, votes),
    /** Şifresiz / herkese açık (true), müşteriye şifreli (false), bilinmiyor (null) — kullanıcı oylarından */
    publicAccess: publicAccessOf(row.public_access, votes),
    source: row.source,
    createdAt: row.created_at,
    closedAt: row.closed_at ?? null,
    stats: computeStats(row.category, votes),
    status: computeStatus(reports),
    isFavorite: !!favorite,
    myVote: voteJson(userId ? votes.find((v) => v.user_id === userId) : null),
  };
}

const since = () => new Date(Date.now() - STATUS_WINDOW_MS).toISOString();

/**
 * Bildirim ekleme ifadesi: aynı kullanıcının aynı türdeki bildirimi 3 saat içinde tekrar sayılmaz
 * (kontrol ve ekleme tek SQL'de; batch içinde de kullanılabilir).
 */
const addReportStmt = (placeId, userId, type) => [
  `INSERT INTO status_reports (place_id, user_id, report_type, created_at)
   SELECT ?, ?, ?, ? WHERE NOT EXISTS (
     SELECT 1 FROM status_reports WHERE place_id = ? AND user_id = ? AND report_type = ? AND created_at >= ?)`,
  [placeId, userId, type, new Date().toISOString(), placeId, userId, type, since()],
];

const UPSERT_VOTE = `INSERT INTO votes (place_id, user_id, cleanliness, comfort, is_paid, price_amount, comment, toilet_type, public_access, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, place_id) DO UPDATE SET
         cleanliness = excluded.cleanliness, comfort = excluded.comfort, is_paid = excluded.is_paid,
         price_amount = excluded.price_amount, comment = excluded.comment, toilet_type = excluded.toilet_type, public_access = excluded.public_access,
         updated_at = excluded.updated_at`;

/** Katkı = verdiği oy sayısı + gönderdiği durum bildirimi sayısı */
export async function contributionsOf(db, userId) {
  return (
    (await db.get('SELECT COUNT(*) AS n FROM votes WHERE user_id = ?', [userId])).n +
    (await db.get('SELECT COUNT(*) AS n FROM status_reports WHERE user_id = ?', [userId])).n
  );
}
const group = (rows) => {
  const m = new Map();
  for (const r of rows) {
    if (!m.has(r.place_id)) m.set(r.place_id, []);
    m.get(r.place_id).push(r);
  }
  return m;
};

/**
 * Mekan satırları önbelleği (on binlerce OSM mekanı her istekte veritabanından okunmasın). places tablosuna her yazım
 * db.placesVersion()'ı artırır; sürüm değişince yeniden okunur. Oy/bildirim/favori her istekte tazedir.
 */
const rowCache = new WeakMap();
async function placeRows(db) {
  const version = await db.placesVersion?.();
  const hit = rowCache.get(db);
  if (version !== undefined && hit?.version === version) return hit.rows;
  const rows = await db.all('SELECT * FROM places ORDER BY name');
  if (version !== undefined) rowCache.set(db, { version, rows });
  return rows;
}

/** Kompakt listede satır alanları (istemci src/lib/compactPlaces.ts ile açar) */
export const COMPACT_FIELDS = ['id', 'name', 'category', 'province', 'district', 'lat', 'lng', 'photoCredit'];

/** Hiç düzenlenmemiş OSM kaydı: diğer tüm alanları varsayılan, tek satırla gönderilebilir */
const isPlainOsm = (p) =>
  p.source === 'osm' && !p.closed_at && !p.photo_file && p.address == null && p.hours == null && !p.accessible && !p.baby_changing &&
  p.toilet_type == null && p.public_access == null;

/**
 * Düz OSM satırlarının JSON metni — kullanıcıdan ve oylardan bağımsız, yalnızca places değişince yeniden üretilir.
 * (Her istekte 48 bin satırı yeniden serileştirmek bellek ve işlemciyi zorlar.)
 */
const plainCache = new WeakMap();
async function plainRows(db) {
  const version = await db.placesVersion?.();
  const hit = plainCache.get(db);
  if (version !== undefined && hit?.version === version) return hit;
  const plain = (await placeRows(db)).filter(isPlainOsm);
  const out = {
    version,
    ids: new Set(plain.map((p) => p.id)),
    json: JSON.stringify(plain.map((p) => [p.id, p.name, p.category, p.province, p.district, p.lat, p.lng, creditJson(p.photo_credit)])),
  };
  if (version !== undefined) plainCache.set(db, out);
  return out;
}

/** Düz OSM satırının kompakt biçimi (istemci src/lib/compactPlaces.ts; statik dosya scripts/osm-static.mjs) */
export const compactRow = (p) => [p.id, p.name, p.category, p.province, p.district, p.lat, p.lng, creditJson(p.photo_credit)];

/**
 * Düz olmayan OSM kaydı (yönetici düzenlemiş/kapatmış/fotoğraf eklemiş): isPlainOsm'in tersi + ad/konum düzenlemesi
 * (updated_at). migrations/0003'teki kısmi indeksle aynı koşul: D1'de bütün OSM satırları taranmaz.
 */
const OSM_CHANGED = `source = 'osm' AND (closed_at IS NOT NULL OR photo_file IS NOT NULL OR address IS NOT NULL OR hours IS NOT NULL
  OR accessible != 0 OR baby_changing != 0 OR toilet_type IS NOT NULL OR public_access IS NOT NULL OR updated_at != created_at)`;

/**
 * Statik OSM dosyası kipinde (Cloudflare) okunan mekanlar: OSM dışı olanlar, düzenlenmiş OSM kayıtları ve
 * oy/bildirim/favori almış OSM kayıtları. On binlerce düz OSM satırı veritabanından hiç okunmaz.
 */
const specialCache = new WeakMap();
async function specialRows(db, voteIds) {
  const version = await db.placesVersion?.();
  const hit = specialCache.get(db);
  let base = hit?.version === version && version !== undefined ? hit.rows : null;
  if (!base) {
    // source < / > 'osm': indeksli aralık (!= tüm tabloyu tarar); INDEXED BY: OSM satırları kısmi indeksten okunur
    base = await db.all(
      `SELECT * FROM places WHERE source < 'osm' UNION ALL SELECT * FROM places WHERE source > 'osm'
       UNION ALL SELECT * FROM places INDEXED BY places_osm_changed WHERE ${OSM_CHANGED}`,
    );
    if (version !== undefined) specialCache.set(db, { version, rows: base });
  }
  const have = new Set(base.map((p) => p.id));
  const extra = [...voteIds].filter((id) => !have.has(id));
  const rows = base.slice();
  // Oy/bildirim/favori almış düz OSM kayıtları: kimlikle (birincil anahtar) okunur
  for (let i = 0; i < extra.length; i += 90) {
    const part = extra.slice(i, i + 90);
    rows.push(...(await db.all(`SELECT * FROM places WHERE id IN (${part.map(() => '?').join(',')})`, part)));
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Mekan listesi.
 * - Varsayılan: tam nesne dizisi — düz OSM kayıtları (on binlerce) yalnızca oy/bildirim/favori almışlarsa dahil.
 * - compact: { fields, defaults, places, rowsJson } — rowsJson tüm düz OSM satırları (JSON metni); places'taki tam
 *   nesneler aynı kimlikli satırın yerine geçer (oy almış OSM mekanı vb.). defaults: tür başına boş istatistik ve durum.
 */
export async function listPlaces(db, userId, { includeClosed = false, compact = false, staticRows = null } = {}) {
  if (compact && staticRows) return listWithStaticRows(db, userId, { includeClosed, staticRows });
  // Turso'da her sorgu bir ağ isteği: hepsi paralel
  const [allRows, plain, voteRows, reportRows, favRows] = await Promise.all([
    placeRows(db),
    plainRows(db),
    db.all('SELECT * FROM votes'),
    db.all('SELECT * FROM status_reports WHERE created_at >= ? AND resolved_at IS NULL', [since()]),
    userId ? db.all('SELECT place_id FROM favorites WHERE user_id = ?', [userId]) : [],
  ]);
  const votes = group(voteRows);
  const reports = group(reportRows);
  const favs = new Set(favRows.map((f) => f.place_id));
  const places = allRows
    .filter((p) => (includeClosed || !p.closed_at) && (!plain.ids.has(p.id) || votes.has(p.id) || reports.has(p.id) || favs.has(p.id)))
    .map((p) => placeJson(p, votes.get(p.id) ?? [], reports.get(p.id) ?? [], userId, favs.has(p.id)));
  if (!compact) return places;
  return {
    fields: COMPACT_FIELDS,
    defaults: { stats: Object.fromEntries(CATEGORIES.map((c) => [c, computeStats(c, [])])), status: computeStatus([]) },
    places,
    rowsJson: plain.json,
    rowsVersion: plain.version,
  };
}

/**
 * Kompakt liste, düz OSM satırları statik dosyadan (staticRows: { url, version }, bkz. scripts/osm-static.mjs):
 * yanıtta satırlar yerine rowsUrl ve hidden (dosyada olup gösterilmeyecek kimlikler: silinmiş/kapalı OSM kayıtları).
 */
async function listWithStaticRows(db, userId, { includeClosed, staticRows }) {
  const [voteRows, reportRows, favRows, removed] = await Promise.all([
    db.all('SELECT * FROM votes'),
    db.all('SELECT * FROM status_reports WHERE created_at >= ? AND resolved_at IS NULL', [since()]),
    userId ? db.all('SELECT place_id FROM favorites WHERE user_id = ?', [userId]) : [],
    db.all("SELECT id FROM seed_removed WHERE id LIKE 'osm-%'"),
  ]);
  const votes = group(voteRows);
  const reports = group(reportRows);
  const favs = new Set(favRows.map((f) => f.place_id));
  const rows = await specialRows(db, new Set([...votes.keys(), ...reports.keys(), ...favs]));
  const hidden = removed.map((r) => r.id);
  const places = [];
  for (const p of rows) {
    if (p.closed_at && !includeClosed) {
      if (p.source === 'osm') hidden.push(p.id);
      continue;
    }
    places.push(placeJson(p, votes.get(p.id) ?? [], reports.get(p.id) ?? [], userId, favs.has(p.id)));
  }
  return {
    fields: COMPACT_FIELDS,
    defaults: { stats: Object.fromEntries(CATEGORIES.map((c) => [c, computeStats(c, [])])), status: computeStatus([]) },
    places,
    hidden,
    rowsUrl: staticRows.url,
    rowsJson: null,
    rowsVersion: await db.placesVersion?.(), // dosya sürümü rowsUrl'de (ETag'in özetine girer)
  };
}

// Sunucu her açıldığında places sürüm sayacı sıfırlanır: ETag'ler açılışlar arasında karışmasın
// (ilk kullanımda üretilir: Cloudflare Workers'ta modül yüklenirken rastgele değer üretilemez)
let bootId = null;
const BOOT_ID = () => (bootId ??= randomBytes(4).toString('hex'));

/**
 * Kompakt listeyi yazar: büyük satır metni tek parça olarak (yeniden birleştirmeden) gönderilir.
 * ETag = açılış + satır sürümü + geri kalan (kullanıcıya özel, küçük) kısmın özeti; tarayıcı her açılışta yeniden
 * doğrular, değişiklik yoksa 304 ile ~1 MB yeniden indirilmez.
 */
export function sendCompact(req, res, { rowsJson, rowsVersion, ...rest }) {
  const head = JSON.stringify(rest);
  // Sürüm sayaçsa süreç içidir (açılışla sıfırlanır); metinse (Cloudflare D1) veritabanında ortaktır
  const scope = typeof rowsVersion === 'number' ? BOOT_ID() : 'db';
  const etag = `W/"${scope}-${rowsVersion}-${createHash('sha1').update(head).digest('base64url').slice(0, 16)}"`;
  res.set({ ETag: etag, 'Cache-Control': 'private, no-cache' });
  if (rowsVersion !== undefined && req.get('If-None-Match') === etag) return res.status(304).end();
  res.type('json');
  if (rowsJson === null) return res.end(head); // statik dosya kipi: satırlar rowsUrl'de
  res.write(`${head.slice(0, -1)},"rows":`);
  res.write(rowsJson);
  res.end('}');
}

/** includeClosed: yönetim için kalıcı kapalı mekanları da döndür (closedAt alanıyla) */
export async function getPlace(db, id, userId, { includeClosed = false } = {}) {
  const [row, votes, reports, fav] = await Promise.all([
    db.get('SELECT * FROM places WHERE id = ?', [id]),
    db.all('SELECT * FROM votes WHERE place_id = ?', [id]),
    db.all('SELECT * FROM status_reports WHERE place_id = ? AND created_at >= ? AND resolved_at IS NULL', [id, since()]),
    userId ? db.get('SELECT 1 FROM favorites WHERE user_id = ? AND place_id = ?', [userId, id]) : null,
  ]);
  if (!row || (row.closed_at && !includeClosed)) return null;
  return placeJson(row, votes, reports, userId, fav);
}

/**
 * Oy gövdesini doğrular. Hata metni ya da temizlenmiş oy döner.
 * Boş/sayı olmayan ücret tutarı "tutar yok" sayılır.
 */
export function parseVote(body) {
  const star = (n) => Number.isInteger(n) && n >= 1 && n <= 5;
  if (!star(body?.cleanliness) || !star(body?.comfort)) return 'Temizlik ve konfor 1-5 arası olmalı.';
  const fee = feeFromBody(body);
  if (!fee) return 'Ücretli, ücretsiz ya da müşterilere açık seçimi yapın.';
  // Ücret: sayı ya da sayı metni ("12,5" dahil); başka tür (dizi, nesne, "abc") reddedilir
  const rawPrice = body.priceAmount;
  let priceAmount = null;
  if (rawPrice !== '' && rawPrice != null) {
    if (typeof rawPrice !== 'number' && typeof rawPrice !== 'string') return 'Ücret tutarı sayı olmalı.';
    priceAmount = typeof rawPrice === 'number' ? rawPrice : Number(rawPrice.trim().replace(',', '.'));
    if (!Number.isFinite(priceAmount)) return 'Ücret tutarı sayı olmalı.';
  }
  if (priceAmount !== null && (priceAmount < 0 || priceAmount > 1000)) return 'Ücret tutarı 0-1000 ₺ arasında olmalı.';
  let comment;
  try {
    comment = optionalText(body.comment, 280, 'Yorum', { multiline: true });
  } catch (msg) {
    return msg;
  }
  const toiletType = body.toiletType ?? null;
  if (toiletType !== null && !TOILET_TYPES.includes(toiletType)) return 'Geçersiz tuvalet tipi.';
  const publicAccess = body.publicAccess ?? null;
  if (publicAccess !== null && typeof publicAccess !== 'boolean') return 'Geçersiz erişim seçimi.';
  return {
    cleanliness: body.cleanliness,
    comfort: body.comfort,
    fee,
    feeCode: FEE_CODE[fee], // veritabanındaki is_paid değeri
    priceAmount: fee === 'paid' && priceAmount ? Math.round(priceAmount * 100) / 100 : null,
    comment,
    toiletType,
    publicAccess,
  };
}

/**
 * osmStatic: () => { url, version } | null — statik OSM dosyası (Cloudflare), yoksa satırlar veritabanından.
 * mapillary: createMapillary() — Mapillary fotoğraflı mekanlarda güncel görsel adresi.
 */
export function placeRoutes(db, writeLimit, photos, osmStatic = () => null, mapillary = null) {
  const r = asyncRouter();
  r.param('id', placeIdParam);
  // Kalıcı kapalı mekanlar herkese açık uçlarda yok sayılır
  const exists = (id) => db.get('SELECT 1 FROM places WHERE id = ? AND closed_at IS NULL', [id]);

  // ?compact=1: on binlerce OSM mekanı dahil küçük biçim (istemci bunu kullanır); parametresiz: düz OSM kayıtları hariç tam dizi
  r.get('/', async (req, res) => {
    if (req.query.compact === '1') return sendCompact(req, res, await listPlaces(db, req.user?.id, { compact: true, staticRows: osmStatic() }));
    res.json(await listPlaces(db, req.user?.id));
  });

  /** Mekan fotoğrafı (liste yanıtını küçük tutmak için ayrı uç nokta); OSM mekanında Wikimedia Commons görseline yönlendirir */
  r.get('/:id/photo', async (req, res) => {
    const row = await db.get('SELECT photo_file, photo_credit FROM places WHERE id = ?', [req.params.id]);
    const credit = !row?.photo_file && photoCredit(row?.photo_credit);
    if (credit?.source === 'mapillary') {
      // Mapillary adresleri süreli: her seferinde kimlikten alınır (yalıtım belleğinde 1 saat), tarayıcı 1 saat tutar
      const url = await mapillary?.thumb(credit.id, req.query.size);
      if (!url) return res.status(404).json({ error: 'Fotoğraf yok.' });
      res.set('Cache-Control', 'public, max-age=3600');
      return res.redirect(302, url);
    }
    if (credit) {
      res.set('Cache-Control', 'public, max-age=86400');
      // ?size=thumb: listedeki küçük resim için Commons'un standart 250 px boyutu (960 px yerine ~10 kat küçük)
      return res.redirect(302, req.query.size === 'thumb' ? credit.url.replace(/\/960px-/, '/250px-') : credit.url);
    }
    await photos.send(res, row?.photo_file);
  });

  /** Yorumlu son 20 oy (herkese açık), yazarın görünen adı ve avatarıyla */
  r.get('/:id/reviews', async (req, res) => {
    if (!(await exists(req.params.id))) return res.status(404).json({ error: 'Mekan bulunamadı.' });
    const rows = await db.all(
      `SELECT v.*, u.username, u.display_name, u.avatar_url FROM votes v JOIN users u ON u.id = v.user_id
       WHERE v.place_id = ? AND v.comment IS NOT NULL ORDER BY v.updated_at DESC LIMIT 20`,
      [req.params.id],
    );
    res.json(
      rows.map((v) => ({
        userId: v.user_id,
        username: v.username,
        displayName: v.display_name || v.username,
        avatarUrl: v.avatar_url ?? null,
        ...voteJson(v),
        updatedAt: v.updated_at,
      })),
    );
  });

  r.put('/:id/vote', writeLimit, requireUser, async (req, res) => {
    if (!(await exists(req.params.id))) return res.status(404).json({ error: 'Mekan bulunamadı.' });
    const v = parseVote(req.body);
    if (typeof v === 'string') return res.status(400).json({ error: v });
    const now = new Date().toISOString();
    await db.run(UPSERT_VOTE, [req.params.id, req.user.id, v.cleanliness, v.comfort, v.feeCode, v.priceAmount, v.comment, v.toiletType, v.publicAccess, now, now]);
    res.json(await getPlace(db, req.params.id, req.user.id));
  });

  /** Canlı durum bildirimi; aynı kullanıcının aynı türdeki bildirimi 3 saat içinde tekrar sayılmaz */
  r.post('/:id/reports', writeLimit, requireUser, async (req, res) => {
    if (!(await exists(req.params.id))) return res.status(404).json({ error: 'Mekan bulunamadı.' });
    const type = req.body?.type;
    if (!REPORT_TYPES.includes(type)) return res.status(400).json({ error: 'Geçersiz bildirim türü.' });
    await db.run(...addReportStmt(req.params.id, req.user.id, type));
    res.json(await getPlace(db, req.params.id, req.user.id));
  });

  /**
   * Yolculuk sonu değerlendirmesi. Açıksa oy (upsert) + "open" bildirimi; kapalıysa yalnızca "closed".
   * Kağıt yoksa "no_supplies". Hepsi tek işlemde.
   */
  r.post('/:id/arrival', writeLimit, requireUser, async (req, res) => {
    if (!(await exists(req.params.id))) return res.status(404).json({ error: 'Mekan bulunamadı.' });
    const { wasOpen, hadPaper = null } = req.body ?? {};
    if (typeof wasOpen !== 'boolean') return res.status(400).json({ error: '“Açık mıydı?” sorusunu yanıtlayın.' });
    if (hadPaper !== null && typeof hadPaper !== 'boolean') return res.status(400).json({ error: 'Geçersiz “Kağıt var mıydı?” yanıtı.' });
    const v = wasOpen ? parseVote({ ...req.body, comment: null, toiletType: null }) : null;
    if (typeof v === 'string') return res.status(400).json({ error: v });
    const now = new Date().toISOString();
    const stmts = [];
    if (v) {
      // Var olan oydaki yorum, tuvalet tipi ve erişim cevabı korunur
      const prev = await db.get('SELECT comment, toilet_type, public_access FROM votes WHERE place_id = ? AND user_id = ?', [req.params.id, req.user.id]);
      stmts.push([UPSERT_VOTE, [req.params.id, req.user.id, v.cleanliness, v.comfort, v.feeCode, v.priceAmount, prev?.comment ?? null, prev?.toilet_type ?? null,
        prev?.public_access ?? null, now, now]]);
    }
    stmts.push(addReportStmt(req.params.id, req.user.id, wasOpen ? 'open' : 'closed'));
    if (wasOpen && hadPaper === false) stmts.push(addReportStmt(req.params.id, req.user.id, 'no_supplies'));
    await db.batch(stmts); // tek işlem
    res.json({ place: await getPlace(db, req.params.id, req.user.id), contributions: await contributionsOf(db, req.user.id) });
  });

  return r;
}

export function favoriteRoutes(db, writeLimit) {
  const r = asyncRouter();
  r.param('placeId', placeIdParam);
  r.use(writeLimit, requireUser);
  r.put('/:placeId', async (req, res) => {
    if (!(await db.get('SELECT 1 FROM places WHERE id = ?', [req.params.placeId]))) return res.status(404).json({ error: 'Mekan bulunamadı.' });
    await db.run('INSERT OR IGNORE INTO favorites (user_id, place_id, created_at) VALUES (?, ?, ?)', [req.user.id, req.params.placeId, new Date().toISOString()]);
    res.status(204).end();
  });
  r.delete('/:placeId', async (req, res) => {
    await db.run('DELETE FROM favorites WHERE user_id = ? AND place_id = ?', [req.user.id, req.params.placeId]);
    res.status(204).end();
  });
  return r;
}
