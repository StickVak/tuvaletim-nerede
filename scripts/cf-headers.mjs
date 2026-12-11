/**
 * Cloudflare Workers Static Assets için _headers dosyası üretir. Worker'a uğramadan sunulan statik dosyalar
 * (index.html, JS/CSS, görseller) Node sunucusunun verdiği güvenlik başlıklarının aynısını alır.
 *
 *   node scripts/cf-headers.mjs dist          → kullanıcı uygulaması (CSP, index.html'deki satır içi betiğin hash'iyle)
 *   node scripts/cf-headers.mjs admin/dist --admin → yönetim paneli
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { appCsp, commonHeaders, inlineScriptHashes } from '../server/security.js';
import { adminHeaders } from '../admin/server/app.js';

const dir = process.argv[2] ?? 'dist';
const admin = process.argv.includes('--admin');
const headers = admin
  ? adminHeaders({ production: true })
  : {
      ...commonHeaders({ production: true }),
      'Content-Security-Policy': appCsp({ scriptHashes: inlineScriptHashes(readFileSync(`${dir}/index.html`, 'utf8')), upgrade: true }),
    };
const lines = ['/*', ...Object.entries(headers).map(([k, v]) => `  ${k}: ${v}`), '', '/assets/*', '  Cache-Control: public, max-age=31536000, immutable', ''];
// OSM satır dosyasının adı içerik özetidir (scripts/osm-static.mjs): süresiz önbellek
if (!admin) lines.push('/osm/*', '  Cache-Control: public, max-age=31536000, immutable', '');
writeFileSync(`${dir}/_headers`, lines.join('\n'));
console.log(`[cf] ${dir}/_headers yazıldı (${Object.keys(headers).length} başlık)`);
