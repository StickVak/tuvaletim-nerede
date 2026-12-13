import express from 'express';
import { openDb } from './db.js';
import { MIN_ADMIN_KEY_LENGTH, optionalUser, requireAdminKey } from './auth.js';
import { authRoutes } from './routes/auth.js';
import { placeRoutes } from './routes/places.js';
import { pendingRoutes } from './routes/pending.js';
import { adminRoutes } from './routes/admin.js';
import { favoriteRoutes } from './routes/places.js';
import { avatarRoutes, profileRoutes, userRoutes } from './routes/profile.js';
import { DEFAULT_LIMITS, chain, clientIp, ipKey, rateLimit, userKey } from './ratelimit.js';
import { errorHandler, requireObjectBody, securityHeaders } from './security.js';
import { createMailer } from './mailer.js';
import { createPhotoStore, migrateInlinePhotos } from './photos.js';
import { createDeviceStore } from './devices.js';
import { syncOsmPlaces } from './osmPlaces.js';
import { legalRoutes } from './legal.js';
import { usernameKey } from './identity.js';
import { androidRoutes } from './android.js';
import { createMapillary } from './mapillary.js';
import { dirname, join } from 'node:path';

/**
 * Önceki sürümlerin eklediği örnek (demo) kullanıcıları, oylarını ve avatarlarını siler.
 * avatars: createPhotoStore(). Silinen kullanıcı sayısını döner.
 */
export async function removeDemoData(db, avatars) {
  const demos = await db.all('SELECT id, avatar_url FROM users WHERE is_demo = 1');
  for (const u of demos) {
    await db.deleteUser(u.id);
    if (u.avatar_url) await avatars.remove(u.avatar_url.startsWith('/api/avatars/') ? u.avatar_url.split('/').pop() : u.avatar_url);
  }
  return demos.length;
}

/**
 * dbPath: yerel SQLite dosyası (dbUrl verilmezse). dbUrl/dbAuthToken: Turso (libsql://…).
 * cloudinary: cloudinaryConfig() sonucu; null ise fotoğraflar server/data altında yerel diske yazılır.
 * dataDir: yerel fotoğraf/avatar klasörlerinin kökü (varsayılan: dbPath'in klasörü).
 * adminKey: ADMIN_SECRET_KEY (yönetim API'si yalnızca bu anahtarla açılır; boşsa API kapalı).
 * contactEmail: Gizlilik Politikası / Hizmet Şartları sayfalarındaki iletişim adresi (legalContact()).
 * clientIpHeader: gerçek istemci IP'sini taşıyan güvenilir başlık (Render/Cloudflare: "cf-connecting-ip"); yoksa req.ip.
 * secureCookies: çerezler her zaman Secure (üretim/HTTPS). production: HSTS + upgrade-insecure-requests.
 * scriptHashes: index.html satır içi betiklerinin CSP hash'leri (inlineScriptHashes()).
 * osmStatic: () => { url, version, read } | null — düz OSM satırlarının statik dosyası (Cloudflare; worker/index.js).
 *   Yoksa kompakt liste satırları veritabanından üretir (Node).
 * mapillary: createMapillary({ token: MAPILLARY_TOKEN }) — Mapillary sokak fotoğraflarının güncel adresleri.
 * androidFingerprints: Play imza sertifikalarının SHA-256 parmak izleri (assetlinks.json; parseFingerprints()).
 * limits: false → hız sınırı yok (testler); nesne → DEFAULT_LIMITS üzerine yazar.
 *
 * Cloudflare Workers (worker/index.js): db hazır verilir (openD1), bucket R2 bağlamasıdır ve startup: false —
 * şema/seed dağıtımda kurulur, eski sürüm göçleri (gömülü base64 fotoğraflar, demo kullanıcılar, eski yönetici hesabı)
 * D1'de hiç oluşmaz; süresi dolmuş cihaz kayıtları zamanlanmış görevle temizlenir.
 */
export async function createApp({
  dbPath, dbUrl, dbAuthToken, dataDir = dbPath ? dirname(dbPath) : '.', cloudinary = null, google = null, db: givenDb = null, bucket = null,
  startup = true,
  secret, seedFile, osmFile = null, adminKey = '', limits = {}, mailer = createMailer(), contactEmail = null,
  clientIpHeader = null, secureCookies = false, production = false, scriptHashes = [], androidFingerprints = [], admobInterstitialId = null, osmStatic = () => null, mapillary = createMapillary(),
}) {
  if (adminKey && adminKey.length < MIN_ADMIN_KEY_LENGTH) {
    throw new Error(`ADMIN_SECRET_KEY en az ${MIN_ADMIN_KEY_LENGTH} karakter olmalı.`);
  }
  const db = givenDb ?? (await openDb(dbPath, { seedFile, url: dbUrl, authToken: dbAuthToken }));
  const photos = createPhotoStore({ dir: join(dataDir, 'photos'), folder: 'tuvaletim/places', cloudinary, bucket, bucketPrefix: 'places/' });
  const avatars = createPhotoStore({ dir: join(dataDir, 'avatars'), folder: 'tuvaletim/avatars', cloudinary, bucket, bucketPrefix: 'avatars/', maxBytes: 2 * 1024 * 1024 });
  if (startup) {
    // Eski sürümlerde yönetici bir kullanıcı hesabıydı (admin/admin123); artık yetkisi yok, hesabı kaldır
    for (const { id } of await db.all("SELECT id FROM users WHERE role = 'admin'")) await db.deleteUser(id, { role: 'admin' });
    await migrateInlinePhotos(db, photos);
    await removeDemoData(db, avatars);
    await createDeviceStore(db, secret).prune(); // süresi çoktan dolmuş / iptal edilmiş güvenilir cihaz kayıtları
  }
  // OSM camileri/AVM'leri/zincir kafeleri (on binlerce kayıt): ilk kurulumda eklemek uzun sürebilir, sunucu beklemeden açılır
  const osmSync = (startup ? syncOsmPlaces(db, osmFile) : Promise.resolve(0))
    .then((n) => {
      if (n) console.log(`[osm] ${n} OSM mekanı (cami/AVM/kafe) eklendi`);
      return n;
    })
    .catch((err) => {
      console.error('[osm] eşitleme başarısız:', err);
      return 0;
    });

  const pass = (_req, _res, next) => next();
  const L = limits === false ? null : { ...DEFAULT_LIMITS, ...limits };
  const limit = (name, message, opts = {}) => (L ? rateLimit(L[name], { name, message, ...opts }) : pass);
  const failed = (s) => s >= 400 && s !== 429;
  const bodyEmail = (req) => (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) || null : null);
  // Giriş adı (kullanıcı adı ya da e-posta) → hesap anahtarı; büyük/küçük harf ve Türkçe I farkı aynı hesaba sayılır
  const loginKey = (req) => (typeof req.body?.username === 'string' && req.body.username.trim() ? usernameKey(req.body.username).slice(0, 254) : null);

  const limits_ = {
    login: chain(
      limit('login', 'Çok fazla hatalı giriş denemesi.', { countIf: failed }),
      limit('loginAccount', 'Bu hesap için çok fazla hatalı giriş denemesi yapıldı.', { key: loginKey, countIf: (s) => s === 401 }),
    ),
    register: chain(
      limit('register', 'Çok fazla kayıt denemesi.'),
      limit('verifyEmail', 'Bu e-posta için çok fazla hatalı kod denemesi yapıldı.', { key: bodyEmail, countIf: (s) => s === 400 }),
    ),
    sendCode: chain(
      limit('sendCode', 'Çok fazla doğrulama kodu istendi.'),
      // Yalnızca gerçekten gönderilen (ya da gönderimi denenen) kodlar sayılır; biçim hataları sayılmaz
      limit('sendCodeEmail', 'Bu e-posta adresine çok fazla kod gönderildi.', { key: bodyEmail, countIf: (s) => s === 200 || s === 202 || s === 503 }),
    ),
    session: limit('session', 'Çok fazla oturum isteği.'),
    oauth: limit('oauth', 'Çok fazla Google ile giriş denemesi.'),
    resetRequest: chain(
      limit('resetRequest', 'Çok fazla şifre sıfırlama isteği.'),
      // E-posta başına: kayıtlı olsun olmasın her adres aynı sayılır (sınır da hesap varlığını sızdırmaz)
      limit('resetRequestEmail', 'Bu e-posta için çok fazla şifre sıfırlama isteği yapıldı.', { key: bodyEmail }),
    ),
    resetConfirm: chain(
      limit('resetConfirm', 'Çok fazla şifre sıfırlama denemesi.'),
      limit('resetConfirmEmail', 'Bu e-posta için çok fazla hatalı kod denemesi yapıldı.', { key: bodyEmail, countIf: (s) => s === 400 }),
    ),
  };
  const writeLimit = chain(limit('write', 'Çok fazla işlem yapıldı.'), limit('writeUser', 'Çok fazla işlem yapıldı.', { key: userKey }));
  const uploadLimit = limit('upload', 'Çok fazla fotoğraf yüklendi.', { key: (req) => userKey(req) ?? ipKey(req) });
  const adminAuthLimit = limit('adminAuth', 'Çok fazla hatalı yönetici anahtarı denemesi.', { countIf: (s) => s === 401 });
  // Kaba DoS tamponu; fotoğraf/avatar GET'leri (liste kaydırırken çok sayıda) hariç
  const apiLimit = limit('api', 'Çok fazla istek gönderildi.', { key: (req) => (req.method === 'GET' && /\/photo$|^\/avatars\//.test(req.path) ? null : ipKey(req)) });

  const app = express();
  app.disable('x-powered-by');
  app.locals.db = db;
  app.locals.osmSync = osmSync;
  app.locals.photos = photos;
  app.locals.secureCookies = secureCookies;
  // Vite proxy (127.0.0.1) arkasında gerçek istemci IP'si X-Forwarded-For'dan okunur (üretimde TRUST_PROXY ile değişir)
  app.set('trust proxy', 'loopback');
  app.use(clientIp({ header: clientIpHeader }));
  app.use(securityHeaders({ scriptHashes, production }));
  app.use(legalRoutes({ contactEmail })); // /gizlilik-politikasi, /hizmet-sartlari (herkese açık düz HTML)
  app.use('/api', apiLimit);
  app.use(androidRoutes(db, { fingerprints: androidFingerprints, admobInterstitialId })); // /.well-known/assetlinks.json, /api/app/version
  // Gövde sınırı: fotoğraf taşıyan uçlar dışında 100 KB (büyük gövdeyle bellek/CPU tüketimi engellenir)
  app.use(['/api/pending', '/api/admin'], express.json({ limit: '7mb' }));
  app.use('/api/profile/avatar', express.json({ limit: '3mb' }));
  app.use(express.json({ limit: '100kb' }));
  app.use(requireObjectBody);
  app.use(optionalUser(db, secret));
  app.use('/api/auth', authRoutes(db, secret, { limits: limits_, writeLimit, mailer, google }));
  app.use('/api/places', placeRoutes(db, writeLimit, photos, osmStatic, mapillary));
  app.use('/api/favorites', favoriteRoutes(db, writeLimit));
  app.use('/api/pending', pendingRoutes(db, chain(writeLimit, uploadLimit), photos));
  // Profilden şifre kodu: kullanıcı başına (şifre sıfırlama e-posta sınırıyla aynı: saatte 5)
  const profileCodeLimit = limit('resetRequestEmail', 'Çok fazla kod istendi.', { key: userKey, name: 'profileCode' });
  app.use('/api/profile', profileRoutes(db, { avatars, photos, writeLimit, uploadLimit, codeLimit: profileCodeLimit, secret, mailer }));
  app.use('/api/users', userRoutes(db));
  app.use('/api/avatars', avatarRoutes(avatars));
  app.use('/api/admin', adminAuthLimit, requireAdminKey(adminKey), adminRoutes(db, { photos, avatars, osmStatic }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  /** İsteği yapanın sunucunun gördüğü IP'si (hız sınırı anahtarı) — vekil/trust proxy ayarını doğrulamak için */
  app.get('/api/health/ip', (req, res) => res.set('Cache-Control', 'no-store').json({ ip: req.clientIp }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Bulunamadı.' }));
  app.use(errorHandler);
  return app;
}
