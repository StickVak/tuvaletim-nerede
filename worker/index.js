/**
 * Cloudflare Workers girişi: kullanıcı uygulamasının API'si (Express, server/app.js) + statik site (dist/, Workers
 * Static Assets). Yalnızca wrangler.toml'daki run_worker_first yolları (/api/*, hukuki sayfalar) buraya gelir;
 * diğer her şey (JS/CSS/görseller, SPA sayfaları) Worker çalışmadan doğrudan dist/'ten sunulur.
 *
 * Bağlamalar (wrangler.toml): DB = D1 veritabanı, PHOTOS = R2 deposu (mekan/profil fotoğrafları).
 * Gizli değerler (Cloudflare panelinde Settings → Variables and Secrets) process.env'e gelir: AUTH_SECRET,
 * ADMIN_SECRET_KEY, GOOGLE_CLIENT_ID/SECRET, BREVO_API_KEY, MAIL_FROM, CONTACT_EMAIL, APP_URL, ANDROID_CERT_FINGERPRINTS, MAPILLARY_TOKEN …
 *
 * Express uygulaması ilk istekte kurulur (Workers'ta modül yüklenirken veritabanına erişilemez) ve yalıtım (isolate)
 * yaşadıkça yeniden kullanılır.
 */
import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import express from 'express';
import { createApp } from '../server/app.js';
import { openD1 } from '../server/d1.js';
import { createMailer } from '../server/mailer.js';
import { googleConfig } from '../server/google.js';
import { legalContact } from '../server/legal.js';
import { errorHandler } from '../server/security.js';
import { EXAMPLE_ADMIN_KEY, EXAMPLE_SECRET } from '../server/secret.js';
import { createDeviceStore } from '../server/devices.js';
import { admobUnitFrom, parseFingerprints } from '../server/android.js';
import { createMapillary } from '../server/mapillary.js';

const PORT = 8787;

/** Gerekli gizli değerler: yoksa uygulama açılmaz, panelde ne eksik olduğu loglanır */
function requiredSecrets() {
  const secret = process.env.AUTH_SECRET;
  const adminKey = process.env.ADMIN_SECRET_KEY;
  const missing = [];
  if (!secret || secret === EXAMPLE_SECRET) missing.push('AUTH_SECRET');
  if (!adminKey || adminKey === EXAMPLE_ADMIN_KEY) missing.push('ADMIN_SECRET_KEY');
  if (!env.DB) missing.push('DB (D1 bağlaması)');
  if (missing.length) throw new Error(`Eksik ayar: ${missing.join(', ')} — Cloudflare → Workers → tuvaletim-nerede → Settings → Variables and Secrets`);
  return { secret, adminKey };
}

/**
 * Statik OSM satır dosyası (scripts/osm-static.mjs → dist/osm-manifest.json). Yoksa (ya da SPA yedeği index.html
 * döndüyse) null: liste satırları veritabanından üretilir.
 */
async function loadOsmStatic() {
  try {
    const res = await env.ASSETS.fetch(new Request('https://assets.local/osm-manifest.json'));
    if (!res.ok || !/json/.test(res.headers.get('content-type') ?? '')) return null;
    const m = await res.json();
    if (typeof m?.version !== 'string' || typeof m?.url !== 'string') return null;
    return { version: m.version, url: m.url, read: async () => (await env.ASSETS.fetch(new Request(`https://assets.local${m.url}`))).text() };
  } catch (e) {
    console.warn('[osm] manifest okunamadı:', e?.message);
    return null;
  }
}

async function init() {
  const { secret, adminKey } = requiredSecrets();
  const osmStatic = await loadOsmStatic();
  const mailer = createMailer(process.env);
  if (mailer.configError || mailer.kind === 'console') console.warn(`[mail] e-posta servisi: ${mailer.summary}`);
  if (!env.PHOTOS) console.warn('[foto] PHOTOS (R2) bağlaması yok: fotoğraf yüklemeleri başarısız olur');
  const app = await createApp({
    db: openD1(env.DB),
    bucket: env.PHOTOS ?? null,
    startup: false,
    mailer,
    production: true,
    secureCookies: true,
    clientIpHeader: 'cf-connecting-ip',
    contactEmail: legalContact(process.env),
    google: googleConfig(process.env),
    secret,
    adminKey,
    androidFingerprints: parseFingerprints(process.env.ANDROID_CERT_FINGERPRINTS),
    admobInterstitialId: admobUnitFrom(process.env),
    mapillary: createMapillary({ token: process.env.MAPILLARY_TOKEN || null }),
    osmStatic: () => osmStatic,
  });
  app.set('trust proxy', true);
  return app;
}

let ready = null;
const outer = express();
outer.disable('x-powered-by');

/**
 * Kurulum teşhisi: hangi ayarların eksik olduğunu (yalnızca adları, değerleri asla), veritabanı tablolarının kurulu
 * olup olmadığını, e-posta ve fotoğraf deposunun durumunu söyler. Uygulama açılamasa da yanıt verir.
 */
outer.get('/api/health', async (_req, res) => {
  const report = { ok: true, settings: 'ok', database: 'ok', mail: null, photos: env.PHOTOS ? 'r2' : 'YOK (PHOTOS bağlaması)' };
  try {
    requiredSecrets();
  } catch (e) {
    report.ok = false;
    report.settings = e.message;
  }
  try {
    const row = await env.DB.prepare("SELECT value FROM meta WHERE key = 'places_version'").first();
    if (!row) throw new Error('meta satırı yok');
  } catch (e) {
    report.ok = false;
    report.database = /no such table/i.test(String(e?.message))
      ? 'Tablolar kurulmamış: dağıtım komutu "npm run deploy:worker" olmalı (D1 göçleri) ya da "npm run db:cf" elle çalıştırılmalı'
      : `Veritabanına erişilemedi: ${String(e?.message ?? e).slice(0, 200)}`;
  }
  const mailer = createMailer(process.env);
  report.mail = mailer.configError ? `HATALI: ${mailer.configError}` : mailer.kind === 'console' ? 'YOK (BREVO_API_KEY + MAIL_FROM tanımlayın)' : mailer.kind;
  if (report.mail !== mailer.kind) report.ok = false;
  res.set('Cache-Control', 'no-store').status(report.ok ? 200 : 503).json(report);
});

outer.use(async (req, res, next) => {
  try {
    ready ??= init();
    (await ready)(req, res, next);
  } catch (err) {
    ready = null; // geçici hata (ör. eksik ayar sonradan eklendi): sonraki istek yeniden dener
    next(err);
  }
});
outer.use(errorHandler);
outer.listen(PORT);

const http = httpServerHandler({ port: PORT });

export default {
  fetch: http.fetch,
  /** Günlük bakım (wrangler.toml [triggers]): süresi dolmuş / iptal edilmiş güvenilir cihaz kayıtları */
  async scheduled(_event, _env, ctx) {
    const { secret } = requiredSecrets();
    ctx.waitUntil(createDeviceStore(openD1(env.DB), secret).prune());
  },
};
