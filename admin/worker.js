/**
 * Cloudflare Workers girişi: bağımsız yönetim paneli (admin/server/app.js) + panel arayüzü (admin/dist, Static Assets).
 *
 * Ana uygulamaya istekler Service Binding (env.MAIN) ile gider: internete çıkmaz, ana Worker'ın adresini bilmek
 * gerekmez. Gizli değer: ADMIN_SECRET_KEY (ana Worker'dakiyle AYNI). İsteğe bağlı değişken: MAIN_APP_URL
 * (paneldeki "Uygulamayı aç" bağlantısı, ör. https://tuvaletim-nerede.<hesap>.workers.dev).
 */
import { httpServerHandler } from 'cloudflare:node';
import { env } from 'cloudflare:workers';
import { createAdminServer } from './server/app.js';

const PORT = 8788;
// Service Binding'de adresin alan adı yok sayılır; yalnızca yol ve sorgu ana Worker'a ulaşır
const MAIN_ORIGIN = 'https://tuvaletim-nerede.internal';

const app = createAdminServer({
  getKey: () => process.env.ADMIN_SECRET_KEY ?? '',
  mainApiUrl: MAIN_ORIGIN,
  upstreamFetch: (url, init) => env.MAIN.fetch(new Request(url, init)),
  distDir: null, // arayüz Workers Static Assets ile sunulur
  appUrl: process.env.MAIN_APP_URL || null,
  production: true,
  clientIpHeader: 'cf-connecting-ip',
});
app.set('trust proxy', true);
app.listen(PORT);

export default httpServerHandler({ port: PORT });
