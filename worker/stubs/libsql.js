// Cloudflare Workers'ta veritabanı D1'dir (server/d1.js); libSQL istemcisi pakete dahil edilmez.
export function createClient() {
  throw new Error('libSQL Cloudflare Workers paketinde yok: D1 kullanılır (server/d1.js).');
}
