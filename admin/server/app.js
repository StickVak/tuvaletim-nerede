/**
 * Tuvaletim Nerede? — bağımsız yönetim paneli sunucusu.
 *
 * - Giriş: Google Authenticator'daki 6 haneli kod (TOTP). ADMIN_SECRET_KEY yalnızca Authenticator'ı ilk kez kurmak ya
 *   da telefon kaybolunca yeniden kurmak için istenir. TOTP gizli anahtarı ana veritabanında, ADMIN_SECRET_KEY'den
 *   türetilen anahtarla şifreli durur (totp.js).
 * - Oturum: imzalı, httpOnly, SameSite=Strict OTURUM çerezi (Max-Age yok: tarayıcı kapanınca silinir). 10 dakika
 *   işlem yapılmazsa düşer (her istekte süre uzar), en fazla 12 saat. Sekme kapanınca istemci de oturumu kapatır.
 * - /api/admin/* istekleri ana sunucuya (MAIN_API_URL ya da Service Binding) X-Admin-Key başlığıyla iletilir.
 * - admin/dist (vite build) statik olarak sunulur.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express from 'express';
import { clientIp, rateLimit } from '../../server/ratelimit.js';
import { decryptSecret, encryptSecret, generateSecret, otpauthUrl, verifyTotp } from './totp.js';

export const COOKIE = 'tn_admin';

/**
 * Panelin güvenlik başlıkları (Express yanıtları ve Cloudflare'de statik dosyalar için admin/dist/_headers,
 * bkz. scripts/cf-headers.mjs).
 */
export function adminHeaders({ production = false } = {}) {
  return {
    ...(production ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
    'Permissions-Policy': 'geolocation=(), camera=(), microphone=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      // Cloudinary: eski kalıcı mekan/profil fotoğrafları (ana sunucu oraya yönlendirir)
      "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://server.arcgisonline.com https://res.cloudinary.com https://upload.wikimedia.org https://thumb.wikimedia.org https://*.fbcdn.net",
      "connect-src 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ].join('; '),
  };
}
/** İşlem yapılmazsa oturum bu sürede düşer (her istekte uzar) */
export const SESSION_IDLE_MS = 10 * 60 * 1000;
/** Oturum en fazla bu kadar sürer (sürekli kullanılsa da) */
export const SESSION_MAX_MS = 12 * 60 * 60 * 1000;
/** Authenticator kurulumunda QR gösterildikten sonra kodun girilmesi için süre */
const SETUP_TTL_MS = 10 * 60 * 1000;
const MIN_KEY = 16;
const UPSTREAM_TIMEOUT_MS = 90_000; // Render ücretsiz planında ana servis uykudan ~1 dk'da uyanır

const digest = (s) => createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => timingSafeEqual(digest(a), digest(b));

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/**
 * getKey: ADMIN_SECRET_KEY'i döner (her istekte çağrılır; yerelde anahtar dosyası sonradan oluşabilir).
 * mainApiUrl: ana sunucu kökü, ör. https://tuvaletim.onrender.com
 * production: oturum çerezi her zaman Secure + HSTS. clientIpHeader: gerçek istemci IP başlığı (Render: cf-connecting-ip).
 * upstreamFetch: ana sunucuya istek (Cloudflare'de Service Binding: env.MAIN.fetch — internete çıkmadan).
 * totpNow: Authenticator kodlarının doğrulandığı saat (testlerde ilerletilir).
 */
export function createAdminServer({
  getKey, mainApiUrl, distDir, appUrl = mainApiUrl, limits = {}, production = false, clientIpHeader = null, geocodeFetch = fetch,
  upstreamFetch = fetch, totpNow = () => Date.now(),
}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(clientIp({ header: clientIpHeader }));
  const revoked = new Map(); // çıkış yapılan oturumlar → bitiş zamanı

  // Oturum imzalama anahtarı yönetici anahtarından türetilir: anahtar değişince tüm oturumlar düşer
  const sessionKey = () => createHmac('sha256', getKey()).update('tn-admin-session-v1').digest();
  const sign = (data) => createHmac('sha256', sessionKey()).update(data).digest('base64url');

  /** Oturum belgesi: exp = son işlemden 10 dk sonra, abs = en geç bitiş, n = oturum kimliği */
  function issue(prev = null) {
    const now = Date.now();
    const abs = prev?.abs ?? now + SESSION_MAX_MS;
    const p = { exp: Math.min(now + SESSION_IDLE_MS, abs), abs, n: prev?.n ?? randomBytes(12).toString('base64url') };
    const body = Buffer.from(JSON.stringify(p)).toString('base64url');
    return { token: `${body}.${sign(body)}`, payload: p };
  }

  function verify(token) {
    if (!token || !getKey()) return null;
    const [body, sig] = String(token).split('.');
    if (!body || !sig || !safeEqual(sig, sign(body))) return null;
    try {
      const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      const now = Date.now();
      if (typeof p.exp !== 'number' || typeof p.abs !== 'number' || p.exp < now || p.abs < now || revoked.has(p.n)) return null;
      return p;
    } catch {
      return null;
    }
  }

  // Oturum çerezi: Max-Age yok (tarayıcı kapanınca silinir); çıkışta Max-Age=0
  const cookieAttrs = (req, maxAgeS = null) =>
    `Path=/; HttpOnly; SameSite=Strict${maxAgeS === null ? '' : `; Max-Age=${maxAgeS}`}${req.secure || production ? '; Secure' : ''}`;
  const setSession = (req, res, prev = null) => {
    const { token, payload } = issue(prev);
    res.set('Set-Cookie', `${COOKIE}=${token}; ${cookieAttrs(req)}`);
    return payload;
  };

  // ---------------------------------------------------------------- Authenticator (TOTP) anahtarı
  // Ana veritabanında şifreli (ADMIN_SECRET_KEY'den türetilen anahtarla); kısa süre bellekte tutulur
  let totpCache = { at: 0, secret: undefined };
  let lastStep = -1; // kullanılan son kod adımı: aynı kod ikinci kez geçmez
  async function upstreamJson(path, init = {}) {
    const res = await upstreamFetch(new URL(path, mainApiUrl), {
      ...init,
      headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), 'X-Admin-Key': getKey() },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      redirect: 'manual',
    });
    if (!res.ok && res.status !== 204) throw Object.assign(new Error(`ana sunucu ${res.status}`), { status: res.status });
    return res.status === 204 ? null : res.json();
  }
  async function getTotpSecret() {
    if (totpCache.secret !== undefined && Date.now() - totpCache.at < 30_000) return totpCache.secret;
    const { secret: blob } = await upstreamJson('/api/admin/totp');
    const secret = blob ? decryptSecret(blob, getKey()) : null;
    totpCache = { at: Date.now(), secret };
    return secret;
  }
  async function saveTotpSecret(secret) {
    await upstreamJson('/api/admin/totp', { method: 'PUT', body: JSON.stringify({ secret: encryptSecret(secret, getKey()) }) });
    totpCache = { at: Date.now(), secret };
    lastStep = -1;
  }
  const upstreamError = (res, e) =>
    res.status(502).json({ error: e?.status === 401 ? 'Ana sunucu yönetici anahtarını reddetti: iki serviste ADMIN_SECRET_KEY aynı olmalı.' : 'Ana sunucuya ulaşılamadı. Birkaç saniye sonra tekrar deneyin.' });

  // Kurulum belgesi: QR gösterilen gizli anahtar (şifreli) + bitiş; imzalı, istemcide taşınır
  const setupSign = (data) => createHmac('sha256', sessionKey()).update(`setup:${data}`).digest('base64url');
  const issueSetup = (secret) => {
    const body = Buffer.from(JSON.stringify({ s: encryptSecret(secret, getKey()), e: Date.now() + SETUP_TTL_MS })).toString('base64url');
    return `${body}.${setupSign(body)}`;
  };
  const readSetup = (token) => {
    const [body, sig] = String(token ?? '').split('.');
    if (!body || !sig || !safeEqual(sig, setupSign(body))) return null;
    try {
      const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      return typeof p.e === 'number' && p.e >= Date.now() ? decryptSecret(p.s, getKey()) : null;
    } catch {
      return null;
    }
  };

  // Güvenlik başlıkları: çerçeveye alınamaz, arama motorlarına kapalı, yalnızca kendi kaynakları
  const headers = adminHeaders({ production });
  app.use((_req, res, next) => {
    res.set(headers);
    next();
  });

  app.get('/healthz', (_req, res) => res.type('text').send('ok'));

  const L = limits === false ? null : { login: { windowMs: 15 * 60 * 1000, max: 10 }, ...limits };
  const loginLimit = L
    ? rateLimit(L.login, { name: 'adminLogin', message: 'Çok fazla hatalı deneme.', countIf: (s) => s === 401 })
    : (_req, _res, next) => next();
  const keyReady = (res) => {
    const key = getKey();
    if (key && key.length >= MIN_KEY) return true;
    res.status(503).json({ error: 'Panel yapılandırılmamış: sunucuda ADMIN_SECRET_KEY tanımlı değil.' });
    return false;
  };
  const json = express.json({ limit: '2kb' });

  /** Giriş ekranı: Authenticator kurulu mu, açık oturum var mı */
  app.get('/auth/status', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!keyReady(res)) return;
    try {
      res.json({ configured: Boolean(await getTotpSecret()), session: Boolean(session(req)) });
    } catch (e) {
      upstreamError(res, e);
    }
  });

  /** Günlük giriş: Authenticator kodu */
  app.post('/auth/login', loginLimit, json, async (req, res) => {
    if (!keyReady(res)) return;
    let secret;
    try {
      secret = await getTotpSecret();
    } catch (e) {
      return upstreamError(res, e);
    }
    if (!secret) return res.status(409).json({ error: 'Google Authenticator henüz kurulmamış.', setup: true });
    const step = verifyTotp(secret, req.body?.code, { now: totpNow(), afterStep: lastStep });
    if (step === null) return res.status(401).json({ error: 'Kod hatalı ya da süresi geçmiş. Uygulamadaki güncel kodu girin.' });
    lastStep = step;
    setSession(req, res);
    res.json({ ok: true, appUrl });
  });

  /** Kurulum 1/2 (ilk kez ya da telefon kaybolunca): yönetici anahtarıyla yeni gizli anahtar + QR içeriği */
  app.post('/auth/setup/start', loginLimit, json, (req, res) => {
    if (!keyReady(res)) return;
    const given = req.body?.key;
    if (typeof given !== 'string' || !given || !safeEqual(given.trim(), getKey())) return res.status(401).json({ error: 'Yönetici anahtarı hatalı.' });
    const secret = generateSecret();
    res.set('Cache-Control', 'no-store').json({ secret, otpauth: otpauthUrl(secret), token: issueSetup(secret) });
  });

  /** Kurulum 2/2: Authenticator'ın ilk kodu doğruysa anahtar kaydedilir ve oturum açılır */
  app.post('/auth/setup/confirm', loginLimit, json, async (req, res) => {
    if (!keyReady(res)) return;
    const secret = readSetup(req.body?.token);
    if (!secret) return res.status(400).json({ error: 'Kurulumun süresi doldu. Lütfen baştan başlayın.' });
    const step = verifyTotp(secret, req.body?.code, { now: totpNow() });
    if (step === null) return res.status(401).json({ error: 'Kod hatalı. Authenticator uygulamasındaki güncel 6 haneli kodu girin.' });
    try {
      await saveTotpSecret(secret);
    } catch (e) {
      return upstreamError(res, e);
    }
    lastStep = step;
    setSession(req, res);
    res.json({ ok: true, appUrl });
  });

  const session = (req) => verify(parseCookies(req.headers.cookie)[COOKIE]);

  app.get('/auth/me', (req, res) => {
    const s = session(req);
    if (!s) return res.status(401).json({ error: 'Oturum yok.' });
    const p = setSession(req, res, s);
    res.json({ ok: true, expiresAt: new Date(p.exp).toISOString(), appUrl });
  });

  /** İstemci kullanıcı etkinken ara ara çağırır: oturum süresi uzar */
  app.post('/auth/ping', (req, res) => {
    const s = session(req);
    if (!s) return res.status(401).json({ error: 'Oturumunuz sona erdi. Lütfen tekrar giriş yapın.' });
    const p = setSession(req, res, s);
    res.json({ ok: true, expiresAt: new Date(p.exp).toISOString() });
  });

  app.post('/auth/logout', (req, res) => {
    const s = session(req);
    if (s) revoked.set(s.n, s.abs);
    for (const [n, exp] of revoked) if (exp < Date.now()) revoked.delete(n);
    res.set('Set-Cookie', `${COOKIE}=; ${cookieAttrs(req, 0)}`);
    res.status(204).end();
  });

  /**
   * Oturum + CSRF: değiştiren istekler özel başlık taşımalı (başka siteden form/fetch bu başlığı koyamaz;
   * SameSite=Strict çerezle birlikte iki katmanlı koruma).
   */
  function requireSession(req, res, next) {
    const s = session(req);
    if (!s) return res.status(401).json({ error: 'Oturumunuz sona erdi. Lütfen tekrar giriş yapın.' });
    if (!['GET', 'HEAD'].includes(req.method) && req.get('x-tn-admin') !== '1') return res.status(403).json({ error: 'Geçersiz istek.' });
    setSession(req, res, s); // her işlem 10 dakikalık süreyi yeniler
    next();
  }

  async function forward(req, res, upstreamPath, { withKey }) {
    const hasBody = !['GET', 'HEAD'].includes(req.method) && req.body?.length;
    let upstream;
    try {
      upstream = await upstreamFetch(new URL(upstreamPath, mainApiUrl), {
        method: req.method,
        headers: {
          ...(hasBody ? { 'Content-Type': req.get('content-type') || 'application/json' } : {}),
          ...(withKey ? { 'X-Admin-Key': getKey() } : {}),
        },
        body: hasBody ? req.body : undefined,
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        redirect: 'manual',
      });
    } catch {
      return res.status(502).json({ error: 'Ana sunucuya ulaşılamadı. Birkaç saniye sonra tekrar deneyin.' });
    }
    if (upstream.status === 401 && withKey) {
      // Ana sunucu anahtarı reddetti: iki serviste ADMIN_SECRET_KEY farklı
      return res.status(502).json({ error: 'Ana sunucu yönetici anahtarını reddetti: iki serviste ADMIN_SECRET_KEY aynı olmalı.' });
    }
    // Fotoğraf Cloudinary'de (ya da OSM mekanında Wikimedia Commons / Mapillary'de) ise ana sunucu oraya yönlendirir:
    // yalnızca bu adresler tarayıcıya iletilir
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get('location') ?? '';
      if (!/^https:\/\/(res\.cloudinary\.com|upload\.wikimedia\.org|thumb\.wikimedia\.org|[a-z0-9.-]+\.fbcdn\.net)\//i.test(location)) return res.status(502).json({ error: 'Beklenmeyen yönlendirme.' });
      if (upstream.headers.get('cache-control')) res.set('Cache-Control', upstream.headers.get('cache-control'));
      return res.redirect(upstream.status, location);
    }
    res.status(upstream.status);
    for (const h of ['content-type', 'cache-control']) if (upstream.headers.get(h)) res.set(h, upstream.headers.get(h));
    res.send(Buffer.from(await upstream.arrayBuffer()));
  }

  const rawBody = express.raw({ type: () => true, limit: '8mb' });
  /**
   * Yol kaçışı engeli: "..", kodlanmış nokta/eğik çizgi ya da ters bölü içeren yollar reddedilir
   * (URL çözümlenirken /api/admin dışına çıkıp ana sunucunun başka uçlarına anahtarla ulaşmasın).
   */
  const safeAdminPath = (req, res, next) => {
    const path = req.url.split('?')[0];
    const resolved = new URL(`/api/admin${req.url}`, 'http://x').pathname;
    if (/\.\.|%2e|%2f|%5c|\\/i.test(path) || !resolved.startsWith('/api/admin/')) return res.status(400).json({ error: 'Geçersiz yol.' });
    next();
  };
  app.use('/api/admin', safeAdminPath, requireSession, rawBody, (req, res) => forward(req, res, `/api/admin${req.url}`, { withKey: true }));
  // Mekan fotoğrafları (küçük resimler) ana sunucunun herkese açık ucundan
  app.get('/api/places/:id/photo', requireSession, (req, res) =>
    forward(req, res, `/api/places/${encodeURIComponent(req.params.id)}/photo${req.query.size === 'thumb' ? '?size=thumb' : ''}`, { withKey: false }),
  );
  /**
   * Adres / "ilçe, il" → konum (başvuru ve mekan düzenlemede haritayı odaklamak için). OpenStreetMap Nominatim;
   * yalnızca panel oturumuyla, Türkiye ile sınırlı, saniyede en fazla 1 istek (Nominatim kullanım kuralı),
   * sonuçlar 10 dk bellekte tutulur. Servis yanıt vermezse anlaşılır 502.
   */
  const geoCache = new Map();
  let geoLast = 0;
  app.get('/api/geocode', requireSession, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 200) return res.status(400).json({ error: 'Aranacak adres 2-200 karakter olmalı.' });
    const hit = geoCache.get(q.toLocaleLowerCase('tr'));
    if (hit && hit.exp > Date.now()) return res.json({ result: hit.result });
    const wait = geoLast + 1000 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    geoLast = Date.now();
    try {
      const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'tr', limit: '1', 'accept-language': 'tr' })}`;
      const r = await geocodeFetch(url, { headers: { 'User-Agent': 'tuvaletim-nerede-admin/1.0' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`Nominatim ${r.status}`);
      const [first] = await r.json();
      const result = first ? { lat: Number(first.lat), lng: Number(first.lon), label: String(first.display_name ?? '') } : null;
      geoCache.set(q.toLocaleLowerCase('tr'), { result, exp: Date.now() + 10 * 60 * 1000 });
      res.json({ result });
    } catch (e) {
      console.warn(`[geocode] başarısız: ${e?.message}`);
      res.status(502).json({ error: 'Konum servisine şu an ulaşılamıyor. Konumu haritaya tıklayarak seçebilirsiniz.' });
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Bulunamadı.' }));

  if (distDir && existsSync(distDir)) {
    app.use('/assets', express.static(join(distDir, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use('/assets', (_req, res) => res.sendStatus(404));
    app.use(express.static(distDir, { index: false }));
    app.get(/^\/(?!api|auth)/, (_req, res) => res.set('Cache-Control', 'no-store').sendFile(join(distDir, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Gönderilen veri çok büyük.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Geçersiz istek.' });
    console.error(err);
    res.status(500).json({ error: 'Sunucu hatası.' });
  });
  return app;
}
