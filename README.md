# 🚻 Tuvaletim Nerede?

İzmir'de yakınındaki en uygun tuvaleti bulan, puanların ve ücret bilgisinin **kullanıcı oylarıyla** oluştuğu, PWA uyumlu web uygulaması.

- **Arayüz:** React 18 · Vite · TypeScript · Tailwind CSS · Leaflet (OpenStreetMap) · Lucide
- **Sunucu:** Node.js · Express · SQLite / **libSQL** (`@libsql/client`: yerelde dosya, canlıda **Turso** bulut veritabanı) · fotoğraflar yerelde diskte, canlıda **Cloudinary**'de

## Kurulum

Gerekli: **Node.js 22.6 veya üzeri**.

```bash
npm install
cp .env.example .env      # Windows (cmd): copy .env.example .env
npm run dev
```

`npm run dev` tek komutla dört süreci birlikte başlatır (`concurrently`):

| Süreç | Adres |
|---|---|
| Uygulama (Vite) | <http://localhost:5173> |
| API (Express) | <http://localhost:3001/api> — Vite `/api` isteklerini buraya yönlendirir |
| Yönetim paneli arayüzü (Vite) | <http://localhost:5174> |
| Yönetim paneli sunucusu (Express) | <http://localhost:3002> — panelin `/api` ve `/auth` isteklerini karşılar |

Yönetim paneline **yönetici anahtarı** (`ADMIN_SECRET_KEY`) ile girilir. `.env`'de tanımlı değilse ana sunucu ilk açılışta
rastgele bir anahtar üretip `server/data/.admin-key` dosyasına yazar; panele bu dosyadaki değerle girin.

İlk açılışta `server/data/tuvaletim.db` oluşturulur ve İzmir başlangıç verisi yüklenir.
Veritabanını sıfırlamak için sunucuyu durdurup `server/data/` klasörünü silmeniz yeterli.

Diğer komutlar:

```bash
npm test             # sunucu + admin paneli sunucusu (node:test) + Acil, rota, koridor, filtre testleri
npm run build        # uygulama derlemesi (dist/)
npm run build:admin  # yönetim paneli derlemesi (admin/dist/)
```

### Ortam değişkenleri (`.env`, yalnızca sunucu okur)

| Değişken | Açıklama | Varsayılan |
|---|---|---|
| `AUTH_SECRET` | Oturum belirteçlerini imzalayan gizli anahtar. Tanımlı değilse ya da `.env.example`'daki örnek değer bırakılmışsa sunucu rastgele bir anahtar üretip `server/data/.auth-secret`'e kaydeder. | otomatik üretilir |
| `ADMIN_SECRET_KEY` | Yönetim API'sinin ve panelin tek anahtarı (en az 16 karakter). **Ana servis ve admin servisinde aynı olmalı.** Yerelde tanımsızsa `server/data/.admin-key`'e üretilir. | otomatik üretilir (yerel) |
| `PORT` | API portu | `3001` |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | Tanımlıysa veritabanı **Turso** bulutunda (`libsql://…`); yoksa yerel `server/data/tuvaletim.db` | — (yerel dosya) |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | Üçü de tanımlıysa mekan ve profil fotoğrafları **Cloudinary**'ye yüklenir, veritabanına kalıcı `secure_url` yazılır; yoksa `server/data/photos` ve `server/data/avatars` | — (yerel disk) |
| `ADMIN_PORT` | Yönetim paneli sunucusunun portu (Render'da `PORT` kullanılır) | `3002` |
| `MAIN_API_URL` | Panel sunucusunun bağlanacağı ana sunucu adresi | `http://localhost:3001` |
| `MAIN_APP_URL` | Paneldeki “Uygulamayı aç” bağlantısı (verilmezse `MAIN_API_URL`) | — |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | İkisi de tanımlıysa **Google ile Giriş Yap** açılır (buton görünür); yoksa buton gizli | — |
| `GOOGLE_REDIRECT_URI` | Google callback adresi; boşsa `APP_URL` + `/api/auth/google/callback`, o da yoksa isteğin adresinden türetilir | — |
| `APP_URL` | Uygulamanın herkese açık adresi, ör. `https://tuvaletim-nerede.onrender.com` | — |
| `CONTACT_EMAIL` | Gizlilik Politikası ve Hizmet Şartları sayfalarında gösterilen iletişim e-postası | `MAIL_FROM` adresi |
| `BREVO_API_KEY` | Kayıt doğrulama kodlarını [Brevo](https://www.brevo.com) Transactional Email API ile gönderir (`POST /v3/smtp/email`, `api-key` başlığı) — **öncelikli** | — |
| `RESEND_API_KEY` | Brevo yoksa [Resend](https://resend.com) | — |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Brevo ve Resend yoksa Nodemailer ile SMTP (465 → TLS) | port `587` |
| `MAIL_FROM` | Gönderen: `"Ad <adres>"` ya da yalın adres. **Brevo'da zorunlu** ve Brevo'da doğrulanmış gönderen olmalı; Resend'de doğrulanmış alan adı | Resend: `onboarding@resend.dev`, SMTP: `SMTP_USER` |

Seçilen sağlayıcı açılışta loglanır, ör. `[mail] e-posta servisi: brevo (gönderen: noreply@alanadiniz.com)`. Brevo seçili ama `MAIL_FROM` boş/geçersizse sunucu yine açılır, açılışta `[mail] brevo yapılandırma hatası: MAIL_FROM …` yazılır ve kod istekleri Brevo'ya gitmeden reddedilir (kullanıcı güvenli bir “servis kullanılamıyor” mesajı görür).
E-posta servisi tanımlı değilse doğrulama kodları **sunucu konsoluna** yazılır (`[mail] … için doğrulama kodu: 123456`) — yerel geliştirme için.

**Brevo kurulumu:** Brevo → *SMTP & API* → *API Keys* → yeni anahtar (`xkeysib-…`) → `BREVO_API_KEY`. *Senders, Domains & Dedicated IPs* altında gönderen adresini (ya da alan adını) doğrulayın → `MAIL_FROM`. Hesapta *Authorised IPs* kısıtı açıksa Render'ın değişken IP'leri `403 Unrecognised IP address` alır; kısıtı kapatın. Hata logları Brevo'nun durum kodunu, `code` ve `message` alanlarını içerir (ör. `durum=401 … unauthorized: Key not found`, `400 … Sender … is not valid`); API anahtarı, tam alıcı adresi ve kod loglanmaz.
| `TRUST_PROXY` | Ters vekil (Render vb.) arkasında Express `trust proxy` değeri (HTTPS algılama ve yedek IP çözümü), ör. `1` | — |
| `CLIENT_IP_HEADER` | Gerçek istemci IP'sini taşıyan güvenilir başlık (hız sınırı anahtarı); `none` → yalnızca trust proxy | Render'da `cf-connecting-ip` |

### Üretimde çalıştırma (Cloudflare Workers — önerilen)

Uygulama Cloudflare'in ücretsiz planında tek hesapta çalışır ve **uyumaz** (Render'daki ~1 dakikalık açılış beklemesi yok):

```
tarayıcı ─► tuvaletim-nerede (Worker)  ─► D1 (veritabanı, SQLite)   ─► R2 (fotoğraflar)
             dist/ statik site + /api       migrations/ + seed           places/…, avatars/…
tarayıcı ─► tuvaletim-admin (Worker) ──Service Binding (internete çıkmaz)──► tuvaletim-nerede /api/admin
```

- **API:** mevcut Express uygulaması (`server/app.js`) Workers'ın Node uyumluluğuyla (`nodejs_compat`, `cloudflare:node`)
  olduğu gibi çalışır; giriş noktası [`worker/index.js`](worker/index.js), ayarlar [`wrangler.toml`](wrangler.toml).
- **Statik site:** `dist/` Workers Static Assets ile Worker'ı çalıştırmadan (istek kotası harcamadan) sunulur. Yalnızca
  `/api/*` ve hukuki sayfalar Worker'a gelir. Güvenlik başlıkları (CSP vb.) `dist/_headers`'tan gelir (`scripts/cf-headers.mjs`).
- **Veritabanı (D1):** şema [`migrations/`](migrations) klasöründedir; başlangıç mekanları her dağıtımda
  `scripts/d1-seed.mjs` ile eşitlenir (ücretsiz planda bir istek en fazla 50 sorgu yapabildiğinden açılışta değil).
- **Fotoğraflar (R2):** yeni yüklemeler R2'ye gider ve `/api/...` uçlarından sunulur (depo herkese açık olmak zorunda değil).
  Veritabanındaki eski Cloudinary adresleri çalışmaya devam eder.
- **E-posta:** Brevo ya da Resend (HTTP API). SMTP Workers'ta desteklenmez.
- **Yönetim paneli:** ayrı Worker ([`admin/worker.js`](admin/worker.js), [`admin/wrangler.toml`](admin/wrangler.toml)).

**Kurulum (bir kez, Cloudflare panelinden):**

1. D1 veritabanı (`tuvaletim`) ve R2 deposu (`tuvaletimbucket`) oluşturulur; D1 kimliği `wrangler.toml`'dadır.
2. **Workers & Pages → Create → Import a repository** → bu depo. Ana Worker:
   - *Project name:* `tuvaletim-nerede` (wrangler.toml'daki `name` ile aynı olmalı)
   - *Build command:* boş · *Deploy command:* `npm run deploy:worker` · *Root directory:* `/`
   - *Build variables:* `NODE_VERSION` = `22`
   - Dağıtım komutu sırayla: site derlemesi → D1 göçleri → başlangıç mekanları → `wrangler deploy`.
3. Ana Worker → **Settings → Variables and Secrets** (tür: *Secret*): `AUTH_SECRET`, `ADMIN_SECRET_KEY` (Render'dan
   geliyorsanız oradaki değerlerin **aynısı**, böylece oturumlar düşmez), `APP_URL` (ör. `https://tuvaletim-nerede.<hesap>.workers.dev`),
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BREVO_API_KEY`, `MAIL_FROM`, `CONTACT_EMAIL`.
   Eksik zorunlu değer varsa API `500` döner ve Worker logunda `Eksik ayar: …` yazar.
4. İkinci Worker (aynı depo): *Project name* `tuvaletim-admin`, *Deploy command* `npm run deploy:admin`,
   `NODE_VERSION=22`. Ayarlar: `ADMIN_SECRET_KEY` (ana Worker'dakiyle **aynı**), isteğe bağlı `MAIN_APP_URL`.
   Ana Worker'dan **sonra** kurulmalı (Service Binding ona bağlanır).
5. Google Cloud Console → OAuth istemcisi → *Authorized redirect URIs*'e `https://<ana-worker-adresi>/api/auth/google/callback` ekleyin.

Dağıtım günlüğünde D1 adımı yetki hatası verirse (derleme belirtecinin D1 izni yoksa), *Deploy command*'ı
`npm run build:cf && npx wrangler deploy` yapın ve göçleri kendi bilgisayarınızdan bir kez çalıştırın:
`npx wrangler login` → `npm run db:cf` (seed ya da `migrations/` değiştiğinde tekrarlayın).

**Turso'daki verileri taşımak (tek seferlik, isteğe bağlı):** ilk dağıtımdan sonra kendi bilgisayarınızda
`TURSO_DATABASE_URL=… TURSO_AUTH_TOKEN=… node scripts/turso-to-d1.mjs turso-veri.sql` →
`npx wrangler d1 execute DB --remote --file turso-veri.sql`. Dosya e-posta ve şifre özetleri içerir: depoya eklemeyin, sonra silin.

**Yerelde Workers ile deneme:** depo kökünde `.dev.vars` dosyasına `AUTH_SECRET=…` ve `ADMIN_SECRET_KEY=…` yazıp
`npm run dev:worker` (yerel D1 ve R2 taklidiyle, `http://localhost:8787`). Günlük geliştirme için `npm run dev` (Node) aynen çalışır.

**Ücretsiz plan sınırları ve notlar:**
- Workers: günde 100.000 istek (statik dosyalar sayılmaz). D1: 5 GB, günde 5 milyon satır okuma. R2: 10 GB.
- Ücretsiz planda istek başına işlemci süresi 10 ms'dir. Şifre doğrulaması (scrypt) bilerek yavaş bir işlemdir
  (~40 ms); Cloudflare ara sıra aşımlara genelde izin verir, ama giriş/kayıtta `Error 1102` görülürse ya Workers Paid
  (aylık 5 $) planına geçilmeli ya da şifre özeti parametreleri düşürülmelidir.
- Hız sınırlayıcı ve panel çıkış listesi bellek içidir; Workers'ta her yalıtımda (isolate) ayrı tutulur, yani sınırlar
  yaklaşık uygulanır.
- Mekan listesi önbelleği yalıtımlar arasında D1'deki `meta.places_version` sayacıyla (tetikleyicilerle artar) tazelenir.

### Üretimde çalıştırma (Render: iki ücretsiz Web Service — eski yöntem)

Uygulama ve yönetim paneli **iki ayrı servistir**. Veritabanı (SQLite) yalnızca ana serviste durur; panel verilere
ana servisin `/api/admin` uçlarından, `X-Admin-Key: <ADMIN_SECRET_KEY>` başlığıyla erişir.

```
tarayıcı ──► tuvaletim-admin (admin/server)  ──X-Admin-Key──►  tuvaletim-nerede (server/)  ──► SQLite
             anahtarla giriş, httpOnly çerez                     /api/admin/* yalnızca anahtarla
```

**Kolay yol: Blueprint.** Render → **New → Blueprint** → bu depoyu seçin. [`render.yaml`](render.yaml) iki servisi oluşturur,
`AUTH_SECRET` ve `ADMIN_SECRET_KEY`'i üretir ve anahtarı admin servisine de aktarır. Kurulumda yalnızca admin servisinin
`MAIN_API_URL` değeri sorulur: ana servisin adresini girin (ör. `https://tuvaletim-nerede.onrender.com`).
Panele girmek için anahtarı Render → tuvaletim-nerede → **Environment** → `ADMIN_SECRET_KEY` alanından kopyalayın.

**Elle kurulum** (ana servis zaten varsa):

| | Ana servis (mevcut) | Admin servisi (yeni Web Service, aynı depo) |
|---|---|---|
| Build Command | `npm install && npm run build` | `npm install && npm run build:admin` |
| Start Command | `npm start` | `npm run start:admin` |
| Environment | `AUTH_SECRET`, `ADMIN_SECRET_KEY`, `TRUST_PROXY=1` | **aynı** `ADMIN_SECRET_KEY`, `MAIN_API_URL=https://<ana-servis>.onrender.com`, `TRUST_PROXY=1` |

Anahtar üretmek için: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
Ana serviste `ADMIN_SECRET_KEY` tanımlı değilse yönetim API'si erişilemez olur (Render'da her dağıtımda değişen bir anahtar üretilir).

Ücretsiz planda servisler 15 dakika boşta kalınca uyur; panel ilk istekte ana servisi uyandırır (~1 dakika).

### Android uygulaması (Google Play)

Uygulama Play Store'a **Capacitor** kabuğuyla çıkar (`android/`, GitHub Actions → *Android uygulaması*): paket adı
`com.tuvaletimnerede.app`, içerik bu siteden gelir; her 3 değerlendirmede bir kapatılabilir **AdMob** tam ekran reklamı. Adım adım paketleme, imza parmak izleri (`ANDROID_CERT_FINGERPRINTS` → `/.well-known/assetlinks.json`) ve zorunlu
güncelleme (yönetim paneli → **Uygulama**) için: [docs/android.md](docs/android.md).

### Hizmet Şartları ve Gizlilik Politikası

Sunucu iki herkese açık sayfa üretir (JavaScript gerektirmeyen düz HTML, açık/koyu tema): **`/hizmet-sartlari`** ve **`/gizlilik-politikasi`** (kısa adresler `/terms`, `/privacy` yönlendirir). Metin `server/legal.js` içindedir; değiştirildiğinde `LEGAL_VERSION` güncellenmelidir. İletişim adresi `CONTACT_EMAIL` (yoksa `MAIL_FROM`).

- **E-posta ile kayıt:** “Hizmet Şartları'nı ve Gizlilik Politikası'nı okudum, kabul ediyorum” kutusu zorunludur; işaretlenmeden kod gönderilmez. Sunucu da `acceptTerms: true` olmadan hesabı açmaz (`400`, `field: "terms"`, kod tüketilmez).
- **Google ile:** Kayıt sekmesinde aynı kutu işaretlenmeden Google'a yönlendirilmez; giriş sekmesinde butonun altında “Google ile devam ederek … kabul etmiş olursunuz” notu vardır. Akış `/api/auth/google?terms=1` ile başlar ve bu bilgi imzalı OAuth çerezinde taşınır; kabul olmadan Google ile **yeni hesap açılmaz** (`/?auth_error=terms_required`). Mevcut hesapların girişi etkilenmez.
- Kabul anı ve sürümü `users.terms_accepted_at` / `users.terms_version` sütunlarına yazılır.
- Ayarlar menüsünde “Yasal” bölümünden iki sayfaya ulaşılır; `index.html` `rel="privacy-policy"` / `rel="terms-of-service"` bağlantılarını içerir.

### Google ile Giriş Yap kurulumu

1. [Google Cloud Console](https://console.cloud.google.com/) → **APIs & Services → OAuth consent screen** (Branding): uygulama adı, destek e-postası, *Application home page* `https://tuvaletim-nerede.onrender.com`, *Privacy policy* `https://tuvaletim-nerede.onrender.com/gizlilik-politikasi`, *Terms of service* `https://tuvaletim-nerede.onrender.com/hizmet-sartlari`; kapsamlar `openid`, `email`, `profile`. Yayın durumu *Testing* iken yalnızca eklenen test kullanıcıları girebilir; herkese açmak için *Publish app*.
2. **Credentials → Create credentials → OAuth client ID → Web application**:
   - *Authorized JavaScript origins*: `https://tuvaletim-nerede.onrender.com` (yerel: `http://localhost:5173`)
   - *Authorized redirect URIs*: **`https://tuvaletim-nerede.onrender.com/api/auth/google/callback`** (yerel: `http://localhost:5173/api/auth/google/callback`)
3. Render → ana servis → Environment: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL=https://tuvaletim-nerede.onrender.com` (ya da `GOOGLE_REDIRECT_URI` ile adresi açıkça verin). Açılış logunda `[google] Google ile giriş açık — callback: …` satırı kullanılan adresi gösterir; Google Console'dakiyle **birebir** aynı olmalı (`redirect_uri_mismatch` hatası bundandır).

### Kalıcı veri: Turso + Cloudinary (Render ücretsiz planı için gerekli)

Render'ın ücretsiz planında yerel disk kalıcı değildir: uyku, yeniden başlatma ya da dağıtımda `server/data/` sıfırlanır.
Bu yüzden canlıda veritabanı ve fotoğraflar harici servislerde tutulur (ikisinin de ücretsiz planı yeterlidir):

1. **Turso** (veritabanı): <https://turso.tech> → hesap açın → yeni veritabanı oluşturun (bölge olarak Render servisinize yakın olanı seçin).
   Veritabanı sayfasından **URL**'yi (`libsql://…turso.io`) ve **Create Token** ile bir erişim belirteci alın.
   CLI ile: `turso db create tuvaletim` · `turso db show tuvaletim --url` · `turso db tokens create tuvaletim`.
2. **Cloudinary** (fotoğraflar): <https://cloudinary.com> → hesap açın → **Dashboard / API Keys** sayfasındaki
   *Cloud name*, *API Key* ve *API Secret* değerlerini alın.
3. Render → **ana servis** → **Environment**: `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CLOUDINARY_CLOUD_NAME`,
   `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` ekleyin (Blueprint ilk kurulumda bunları sorar). Admin servisine gerekmez.
4. Açılış loglarında `[db] Turso (…)` ve `[foto] Cloudinary (…)` satırlarını görmelisiniz. Şema ve İzmir başlangıç
   verisi Turso'ya ilk açılışta otomatik kurulur.

Yerel veritabanınızı Turso'ya taşımak isterseniz: `turso db create tuvaletim --from-file server/data/tuvaletim.db`
(yerel fotoğraflar Cloudinary'ye taşınmaz; yerelde kalır).

## Özellikler

- **Gerçek konum:** Açılışta tarayıcının konum izni istenir ve harita GPS konumunuza odaklanır. İzin verilmezse veya konum alınamazsa üstte bir uyarı çıkar; haritada bulunduğunuz noktaya dokunarak konumunuzu işaretlersiniz (yalnızca o oturum için). Konum yokken harita İzmir merkezli açılır.
- **Acil:** 2 km içindeki **ücretsiz** tuvaletler arasından yakınlık (%70) ve puan (%30) ağırlıklı en uygununu seçer; oylanmamış mekan puanda nötr sayılır. 2 km içinde ücretsiz tuvalet yoksa en yakın tuvaleti gösterir. “Hemen Git” uygulama içi yol tarifine geçer.
- **Uygulama içi yol tarifi:** Liste kartındaki, detay penceresindeki “Yol Tarifi” ve Acil'deki “Hemen Git” kullanıcıyı dışarı yönlendirmez; konumunuzdan tuvalete sokaklara oturan yaya rotası haritada çizilir. Üstteki kartta yürüme mesafesi, tahmini süre ve **Rotayı Bitir** bulunur. Rota motoru OSRM'dir ([`src/lib/route.ts`](src/lib/route.ts)): önce gerçek yaya profili olan `routing.openstreetmap.de`, yanıt vermezse `router.project-osrm.org` denenir. Genel demo sunucusu yalnızca araç profili çalıştırdığından orada süre yürüme hızından (4,8 km/sa) hesaplanır. İkisi de yanıt vermezse kesikli kuş uçuşu çizgi çizilir.
- **Hesaplar:** Kayıt Ol / Giriş Yap. Tuvalet eklemek, puan vermek, favori ve durum bildirimi için giriş gerekir.
  - **E-posta doğrulamalı kayıt:** Kullanıcı adı, e-posta (zorunlu, benzersiz) ve şifre girilip **Kod Gönder** denir; e-postaya 6 haneli kod gelir. Kod 10 dakika geçerlidir, en fazla 5 hatalı deneme hakkı vardır; aynı adrese 60 saniyede bir kod istenebilir (geri sayımlı **Kodu Tekrar Gönder**). Kodlar veritabanında düz metin değil HMAC olarak tutulur.
  - **Kararlı gönderim (Brevo / Resend / SMTP):** Her gönderim denemesi 8 sn ile sınırlıdır; zaman aşımı, ağ hatası ve sağlayıcının geçici (5xx / SMTP 4xx) hatalarında kısa bir beklemeyle **aynı kod** 1 kez yeniden gönderilir. Hatalar `timeout / network / rate_limit / provider / config` olarak loglanır (adres maskeli, kod yazılmaz). Zaman aşımında e-posta ulaşmış olabileceğinden kod korunur, kullanıcı kod adımına geçer ve 15 sn sonra yeni kod isteyebilir (`202 delivery: uncertain`). Kesin hatalarda kod silinir ve `503` + `Retry-After` ile ne zaman tekrar denenebileceği bildirilir; kullanıcıya sağlayıcı ayrıntısı gösterilmez.
  - **Arayüz:** Kod isteği sürerken buton kilitlenir (“Kod gönderiliyor…”, çift tıklama/Enter tek istek); bekleme gerekiyorsa saniyelik geri sayım gösterilir (“Tekrar dene (0:27)”, “27 saniye sonra tekrar deneyebilirsiniz.”).
- **Benzersiz hesap:** Kullanıcı adı ve e-posta kırpılıp büyük/küçük harf duyarsız olarak tekildir — Türkçe harfler dahil (`users.username_key` / `email_key` UNIQUE indeksli; SQLite `NOCASE` yalnızca ASCII'yi eşitlediği için). `I/İ/ı/i` tek harf sayılır: büyük harfle yazan aynı hesaba ulaşır, `ali` / `alı` gibi birbirinin taklidi adlar açılamaz. Kayıtta ve Profil'de kullanıcı adı değiştirirken veritabanına yazmadan önce denetlenir (`409`, `field`): “Bu e-posta adresiyle zaten bir hesap mevcut. Lütfen giriş yapın.” / “Bu kullanıcı adı daha önce alınmış. Lütfen farklı bir kullanıcı adı seçin.” — uyarı ilgili alanın altında gösterilir. Eşzamanlı isteklerde UNIQUE indeks aynı yanıtı verir.
- **Google ile Giriş Yap (OAuth 2.0 / OpenID Connect):** `GET /api/auth/google` → Google → `GET /api/auth/google/callback`. CSRF için `state` (imzalı, HttpOnly, 10 dk, tek kullanımlık `tn_oauth` çerezi), PKCE (S256) ve `nonce`; id_token'da `iss`, `aud`, `exp`, `nonce` ve `email_verified` denetlenir. Eşleştirme: `google_id` → aynı e-posta (mevcut hesaba bağlanır, yeni hesap açılmaz) → yeni hesap (Google adından çakışmayan kullanıcı adı, gerekirse sonuna rastgele rakam). E-postası doğrulanmamış eski bir hesaba bağlanırken (ön ele geçirmeye karşı) o hesabın eski şifresi ve oturumları iptal edilir. Başarıda güvenilir cihaz çerezi verilip uygulamaya dönülür; uygulama oturumu sessiz tazelemeyle açar (belirteç URL'de taşınmaz). Google ile açılan hesapların şifresi yoktur.
- **Güvenilir cihaz / kalıcı oturum:** OTP'li kayıt ya da şifreli girişten sonra (“Bu cihazı hatırla”, varsayılan açık) cihaza 256 bit rastgele bir token verilir. Ham token yalnızca `HttpOnly; SameSite=Lax; Path=/api/auth` (HTTPS'te `Secure`) `tn_device` çerezinde durur; veritabanında (`trusted_devices`) sunucu sırrıyla HMAC özeti tutulur. Uygulama yeniden açılınca ya da erişim belirtecinin süresi dolunca istemci `/api/auth/refresh` ile sessizce yeni belirteç alır (`last_used_at` güncellenir, süre 90 gün ileri kayar); giriş ekranı gelmez. Token yok / geçersiz / iptal / süresi dolmuşsa standart giriş akışı. **Bu cihazdan çıkış** yalnızca bu cihazın kaydını iptal eder; Profil'deki **Tüm cihazlardan çıkış** tüm kayıtları iptal eder ve önceden verilmiş tüm erişim belirteçlerini hemen geçersiz kılar. Profil'de güvenilir cihazlar listelenir ve tek tek kaldırılabilir (kaldırılan cihazın belirteci de hemen geçersizleşir). Şifre değişince bu cihaz dışındakiler iptal edilir.
- **Şifremi unuttum:** Giriş ekranındaki bağlantı → e-posta → 6 haneli kod + yeni şifre. Kod kriptografik rastgele (`crypto.randomInt`), veritabanında (`password_resets`) HMAC özeti olarak, 15 dakika geçerli, en fazla 5 hatalı deneme ve tek kullanımlık (koşullu silme: aynı kodla eşzamanlı iki istekten yalnızca biri geçer). Talep yanıtı e-posta kayıtlı olsun olmasın aynıdır ve hemen döner (hesap araması ve gönderim yanıttan sonra yapılır: süreden de hesap varlığı anlaşılmaz); doğrulamadaki tüm hatalar da aynı mesajı verir. Başarıda şifre scrypt ile güncellenir, tüm güvenilir cihazlar iptal edilir ve eski erişim belirteçleri geçersizleşir; kullanıcı yeni şifresiyle giriş yapar. Yalnızca Google ile açılmış hesaplar da bu yolla şifre belirleyebilir.
- **Tuvalet ekleme:** **Dış mekan fotoğrafı (giriş / bina cephesi) zorunludur**; fotoğrafsız başvuru gönderilemez. Görsel tarayıcıda küçültülür, sunucuda içerik baytları doğrulanır; Cloudinary tanımlıysa oraya yüklenip kalıcı `secure_url` kaydedilir (gösterimde otomatik biçim/kalite `f_auto,q_auto`), değilse rastgele adla `server/data/photos/` altına yazılır. Mekan silinince ya da başvuru reddedilince görsel Cloudinary'den de silinir. Yönetim panelinde başvuru ve düzenleme ekranlarında büyük önizleme ve tam ekran görüntüleme vardır.
- **Profilim:** Sağ üstteki avatar/ada tıklayınca açılır. Görünen ad, biyografi (160 karakter), şifre ve profil fotoğrafı (JPEG/PNG/WebP/GIF, en fazla 2 MB) değiştirilebilir; fotoğraf yoksa baş harflerden sarı-siyah avatar gösterilir. Oy/yorum, eklenen tuvalet ve favori sayıları ile etkinlik geçmişi bulunur.
- **Herkese açık profiller:** Yorumlardaki ada/avatara tıklayınca kullanıcının fotoğrafı, adı, biyografisi, katılım tarihi, katkı sayıları ve tüm değerlendirmeleri görünür. Şifre, e-posta ve rol asla dönmez.
- **Güzergah üzerinde bul:** Rota çizildiğinde rota çizgisine en fazla **150 m** uzaklıktaki diğer tuvaletler listede ve haritada **Rota Üzerinde 📍** rozetiyle öne çıkar (bu pinler kümeye girmez). Rota kartındaki **Yol Üstündekileri Göster** anahtarı listeyi ve haritayı yalnızca bunlara ve hedefe indirir ([`src/lib/corridor.ts`](src/lib/corridor.ts)).
- **Varış ve değerlendirme:** Rota aktifken GPS konumu hedefe **20 m** yaklaşınca (rota başına bir kez) ya da **Rotayı Bitir**'e basılınca ekranın ortasında değerlendirme penceresi açılır: Açık mıydı?, Kağıt var mıydı?, Temizlik ★, Konfor ★, Ücretsiz / Ücretli. Gönderince oy ve durum bildirimleri tek seferde kaydedilir, “Katkın için teşekkürler! 💧” mesajıyla toplam katkı sayısı gösterilir ve rota kapanır. “Kapalıydı” yanıtında puan sorulmaz, yalnızca kapalı bildirimi kaydedilir. Katkı = verilen oy sayısı + durum bildirimi sayısı (Profilim'de görünür).
- **Filtreler ve sıralama:** Birlikte seçilebilen çipler — Ücretsiz, Engelli Erişimi, Bebek Bakımı, Şu An Açık, Şifresiz / Herkese Açık, Alafranga, Alaturka, Favorilerim — ve En Yakın / En Temiz / En Ucuz-Ücretsiz / En Çok Oylanan sıralaması.
- **Canlı durum:** Mekan detayından tek tıkla “Temizlik / Tadilat Nedeniyle Kapalı”, “Kağıt / Sabun Yok”, “Çok Kalabalık” bildirimi. Son 3 saatte en az 2 farklı kullanıcı kapalı bildirirse kartta, detayda ve pinde **Geçici Olarak Kapalı Bildirildi** rozeti çıkar ve Acil o mekanı atlar.
- **Favoriler:** Kart ve detaydaki kalp ikonu.
- **Harita kümeleme:** Supercluster (yalnızca görünen kümeler/pinler çizilir); uzaklaşınca yakın pinler sarı-siyah sayı baloncuklarında toplanır (koyu temada ters renkler). Seçili mekan ve rota hedefi kümeye girmez.
- **Örnek veri yok:** Kurgusal kullanıcı veya yorum eklenmez; tüm puanlar gerçek kullanıcılardan gelir. Önceki sürümlerin eklediği örnek profiller (`is_demo = 1`) oyları ve avatarlarıyla birlikte açılışta silinir.
- **Kitle kaynaklı puan ve ücret:**
  - Başlangıç verisinde hiç puan yoktur (`Henüz puanlanmadı · 0 oy`).
  - Puanlama: Temizlik ★1-5, Konfor ★1-5, altında **Ücretli / Ücretsiz**; Ücretli seçilince **Ücret Tutarı (₺)** alanı açılır. İsteğe bağlı kısa yorum.
  - Her kullanıcının her mekana **tek oyu** vardır; tekrar oy verirse oyu güncellenir.
  - Ücret durumu **oy çoğunluğuyla** belirlenir. Oy yokken veya eşitlikte tür varsayılanı geçerlidir: **AVM ücretsiz, diğer tüm türler ücretli**.
  - Ücretli görünen mekanda tutar girilmiş oyların ortalaması gösterilir: `Ücretli • Ort. 12,5 ₺`.
- **Uygulama gibi tam ekran (PWA):** Manifest `display: standalone` (adres çubuğu yok). Durum çubuğu ve açılış ekranı rengi uygulama zeminiyle aynıdır, sarı değildir: manifest `theme_color` / `background_color` `#FFFFFF`; `<meta name="theme-color">` açık temada `#FFFFFF`, koyu temada `#1E1E1E` (ilk boyamada satır içi betik, sonra tema değişince `useTheme` günceller; değerler `src/lib/themeColors.ts`). iOS'ta saydam durum çubuğu, içerik çentik/güvenli alanlara göre hizalanır. Projede yerel Android/TWA/Capacitor sarmalayıcısı yoktur. Mobil tarayıcıda açanlara alttan kapatılabilir **“Uygulamayı Ana Ekrana Ekle (Tam Ekran Kullan)”** çubuğu çıkar: Android/Chrome'da `beforeinstallprompt` ile yerleşik kurulum penceresini açar, iOS Safari'de Paylaş → Ana Ekrana Ekle talimatını gösterir. Kapatılınca 14 gün gösterilmez; ana ekrandan açıldığında ve masaüstünde hiç görünmez.
- **Tema:** Sistem / Açık / Koyu (Ayarlar). Varsayılan cihaz teması; koyu temada harita da koyulaşır.
- **Düzen:** Masaüstünde (≥1024 px) tam ekran harita + sol kenar paneli; telefonda alt panel.
- **Yönetim paneli (ayrı servis, [`admin/`](admin/)):** Kullanıcı uygulamasında yönetim kodu yoktur. Panel yalnızca `ADMIN_SECRET_KEY` ile açılır:
  - **Temiz Kalp ihbarları:** Kullanıcıların “Kapalı / Kağıt-sabun yok / Çok kalabalık” bildirimleri mekan başına gruplanır; aynı sorunu **en az 2 farklı kullanıcı** bildirdiyse mekan *şüpheli* sayılır ve üstte listelenir. **Onayla** → mekan *kalıcı kapalı* işaretlenir ve haritadan gizlenir (silinmez, Mekanlar'dan yeniden açılabilir). **Reddet** → ihbarlar çözülür, mekanın canlı durumunu artık etkilemez (kullanıcının katkı sayısında kalır). Tek tek ihbar silinebilir.
  - **Mekanlar:** arama/filtre, yeni mekan ekleme (haritadan konum seçerek), düzenleme, kalıcı kapatma/yeniden açma, kalıcı silme.
  - **Başvurular:** `+` ile gönderilen mekanlar kart üzerinde, açılır pencere olmadan düzenlenir: ad, tür, il/ilçe, adres (“Adresten bul”), ücret, özellikler ve konum (haritaya tıklama ya da işaretçiyi sürükleme; il/ilçe seçince harita odaklanır). **Değişiklikleri Kaydet** yalnızca değişiklik varsa etkindir; **Onayla** kaydedilmemiş değişiklik varsa önce kaydeder (“Kaydet ve Onayla”), sonra mekanı düzenlenen bilgilerle ve konumda yayınlar.
  - **Kullanıcılar:** oy, yorum, ihbar, eklenen mekan ve son etkinlik; kullanıcı ayrıntısında tek tek oy/ihbar silme ya da kullanıcıyı silme.
  - **Oylar:** oy/yorum moderasyonu (silinen oy istatistiklerden düşer).

## Veritabanı (SQLite / libSQL / Turso)

Şema: [`server/db.js`](server/db.js)

| Tablo | İçerik |
|---|---|
| `users` | id, username, email, password_hash (scrypt), role (`user`), created_at |
| `places` | Onaylı mekanlar: ad, tür, ilçe, adres, konum, fotoğraf, saatler, engelli erişimi, bebek bakım, kaynak (`seed` / `user` / `admin`), `closed_at` (kalıcı kapalı) |
| `votes` | cleanliness, comfort, is_paid, price_amount, comment, toilet_type, user_id, place_id — `UNIQUE(user_id, place_id)` |
| `pending_places` | `+` ile gönderilen, onay bekleyen mekanlar, dış mekan fotoğrafı (`photo_file`) ve ekleyenin ilk oyu (onayda `votes`'a yazılır) |
| `trusted_devices` | id, user_id, device_token_hash (HMAC), device_label, user_agent, created_at, last_used_at, expires_at, revoked_at |
| `email_codes` | Kayıt doğrulama kodları: email, code_hash (HMAC), expires_at (10 dk), attempts (en fazla 5), sent_at |
| `favorites` | user_id, place_id, created_at — birincil anahtar `(user_id, place_id)` |
| `status_reports` | place_id, user_id, report_type (`closed` / `no_supplies` / `crowded` / `open`), created_at, `resolved_at` (yönetici onayladı/reddetti) |
| `seed_removed` | Yöneticinin sildiği seed mekanları (seed eşitlemesi geri getirmez) |

Eski sürümlerin `role = admin` hesabı (admin/admin123) açılışta silinir; yönetim artık yalnızca anahtarla yapılır.
`users` ayrıca display_name, avatar_url, bio, is_demo; `places` ayrıca toilet_type, public_access, added_by içerir. Bu sütunlar eski veritabanlarına açılışta `ALTER TABLE` ile eklenir.

Puan ve ücret durumu saklanmaz; her istekte oylardan hesaplanır ([`server/stats.js`](server/stats.js)).

## Başlangıç verisi (İzmir)

[`server/seed-places.json`](server/seed-places.json): **257 İzmir mekanı** — 36 AVM, 12 belediye tuvaleti, 98 diğer kamuya açık
tuvalet ve **111 zincir şubesi** (OSM): 40 Starbucks, 4 Kahve Dünyası (kafe); 30 Burger King, 13 McDonald's, 11 Popeyes,
9 Köfteci Yusuf, 4 KFC (restoran). Her kayıtta il (`province`) ve listedeki ilçe (`district`). Zincir listesi
`server/cafeChains.js` (`IZMIR_CHAINS`); yenilemek için `NODE_USE_ENV_PROXY=1 node scripts/import-izmir-chains.mjs`.
Şubelerin erişim bilgisi boştur: kullanıcıların puanlarken verdiği "Tuvalet şifreli miydi?" cevaplarının çoğunluğuyla
belirlenir (cevap yoksa "Bilinmiyor").

Seed dosyası başlangıç mekanlarının kaynağıdır: açılışta eksik olanlar eklenir, **dosyadan çıkarılanlar veritabanından da
silinir** (oy/favori/bildirimleriyle; boş dosya hiçbir şey silmez). Kullanıcı ve yönetici eklemelerine dokunulmaz.

- Koordinatlar OpenStreetMap / **Nominatim**'den alınmıştır ve gerçek OSM nesnelerine aittir. Her kaydın `osm` alanında OSM kimliği yer alır.
- Engelli erişimi, bebek bakım ve çalışma saatleri, varsa OSM etiketlerinden gelir. Puan veya oy sayısı **yoktur**.
- Adı istenen 24 noktanın 22'si doğrudan bir OSM kaydına oturur. Şu ikisinin yakınında OSM'de kayıtlı tuvalet olmadığından referans noktasına **yaklaşık** yerleştirilmiştir (`approximate: true`, adreste “(yaklaşık konum)” yazar): *Bornova Merkez Meydan Belediye WC* (Cumhuriyet Meydanı) ve *Karşıyaka İskele / Çarşı Belediye WC* (Karşıyaka Vapur İskelesi). Doğru konum yönetim paneli → Mekanlar → Düzenle'den haritaya tıklanarak düzeltilebilir.
- AVM'ler: il genelinde OSM'de `shop=mall` etiketli ve adı olan tüm kayıtlar (iş hanı, pasaj, çarşı gibi AVM olmayanlar hariç). Migros'un işlettiği AVM'ler OSM'de yalnızca “Migros” adıyla kayıtlı olduğundan “Migros AVM ‹ilçe›” olarak adlandırılır.
- Starbucks: il genelinde OSM'de kayıtlı tüm Starbucks şubeleri. OSM'de olmayan şubeler (özellikle AVM içindekiler) listede yoktur; kullanıcılar sarı **+** butonuyla ekleyebilir.
- Operatörü belediye olarak işaretlenmemiş, adsız kamu tuvaletleri “Umumi Tuvalet – ‹mahalle›” adıyla eklenmiştir.

Veriyi yeniden üretmek için (Nominatim kullanım kuralına uygun: saniyede en fazla 1 istek, yanıtlar `scripts/.nominatim-cache.json`'da önbelleğe alınır):

```bash
node scripts/geocode-seed.mjs > server/seed-places.json          # İzmir
NODE_USE_ENV_PROXY=1 node scripts/geocode-turkey-seed.mjs        # diğer iller (id ile birleştirir; tekrar çalıştırılabilir)
```

### Türkiye geneli mekanlar (OpenStreetMap)

`server/osm-places.json`: Türkiye geneli **AVM'ler**, **Starbucks** şubeleri, **umumi (belediye) tuvaletler** ve
**seyreltilmiş camiler**. Veri © OpenStreetMap katkıcıları (ODbL); cami/AVM fotoğrafları Wikimedia Commons'tan (atıflı).

- **Güncelleme:** GitHub → Actions → **OSM mekanları** → *Run workflow* ([`.github/workflows/osm-import.yml`](.github/workflows/osm-import.yml)).
  İçe aktarma GitHub'ın sunucularında çalışır: Geofabrik'in günlük Türkiye özütünü indirir, `osmium` ile süzer
  (`scripts/osm-pbf-to-cache.mjs`), il/ilçeyi sınır çokgenlerinden yerelde bulur ve dosyayı seçilen dala işler (birkaç
  dakika). `main`'e geldiğinde Cloudflare dağıtımı veritabanını eşitler. Yedek yol (genel Overpass sunucuları, yavaş):
  `NODE_USE_ENV_PROXY=1 node scripts/import-osm-places.mjs .osm-cache --cami-km=1`.
- **Camiler seyreltilir** (Türkiye'de ~48 bin): **şehirde 1,5 km**'lik karelerde birer cami; **kırsalda yalnızca adı olan
  camiler, 5 km**'de bir (köylerin adsız mescitleri alınmaz). Karedeki en belirgin cami seçilir (adı, fotoğrafı, bina olarak
  çizilmiş, Wikipedia/tarihi kaydı). Şehir: 5 km'lik karede en az 8 farklı yerde (1 km'lik kare) cami. Ayarlar:
  `--sehir-km`, `--kirsal-km`, `--sehir-esik` (workflow girdileri `sehir_km`, `kirsal_km`); `stats.camiSecenekler` başka
  ayarların sonuçlarını gösterir.
- **Tuvaletler:** `amenity=toilets`; yalnızca müşteriye/izinle açık olanlar ve özel olanlar alınmaz. Tür: *Belediye*.
- **Kafeler:** yalnızca Starbucks (marka Wikidata Q37158 ya da adı).
- Seed'deki (İzmir) aynı mekanlar ve aynı türden çok yakın kopyalar elenir.
- **Fotoğraflar:** cami/AVM'lerde Wikimedia Commons (OSM'deki bağlantıdan). Commons fotoğrafı olmayan mekanlara
  **Mapillary** sokak fotoğrafı seçilir (`scripts/mapillary-photos.mjs`, görseller Mapillary kapsama karolarından; Graph API'nin
  konum araması uygulama anahtarıyla boş döner): mekana dönük, yakın (tuvalet/kafe 40 m, cami 60 m,
  AVM 150 m), 360° olmayan, yeni olanı. Dosyaya yalnızca görsel kimliği + yazar + lisans (CC BY-SA 4.0) yazılır; Mapillary'nin
  görsel adresleri süreli olduğundan `/api/places/:id/photo` her seferinde kimlikten güncel adresi alır (`server/mapillary.js`).
  Gerekli: **`MAPILLARY_TOKEN`** (mapillary.com → Developers → uygulama kaydı → *Client Token*, `MLY|…`) hem GitHub'da
  (Settings → Secrets and variables → Actions) hem Cloudflare'de (Worker → Variables and Secrets). Workflow'da
  `islem: foto` yalnızca fotoğrafları günceller (OSM verisini yeniden indirmez).

**Cloudflare'de ölçeklenme:** on binlerce düz OSM satırı veritabanından okunmaz. Derlemede `scripts/osm-static.mjs` bunları
`dist/osm/places-<özet>.json` statik dosyasına yazar (Worker/D1 kotası harcamaz, tarayıcı süresiz önbellekler); API
(`/api/places?compact=1`) yalnızca OSM dışı mekanları, düzenlenmiş/oy almış OSM kayıtlarını ve gizlenen kimlikleri
(`hidden`: silinmiş/kalıcı kapalı) gönderir, dosya adresi `rowsUrl`'dedir. D1'deki kopya her dağıtımda değil, yalnızca
dosya değiştiğinde eşitlenir (`scripts/d1-sync.mjs`, özet `settings.osm_hash`); yöneticinin düzenledikleri ezilmez.

Ölçeklenme altyapısı (on binlerce mekan için) yerinde kalır:
- Liste ölçeklenmesi: istemci `GET /api/places?compact=1` kullanır (düz OSM kayıtları dizi satırı, ~4,5 MB → sıkıştırılmış ~1 MB);
  satırlar `places` tablosu değişene kadar bellekte serileştirilmiş tutulur; ETag ile değişmeyen liste 304 döner (yeniden inmez).
  Listeler ilk 50 öğeyi çizer ("Daha fazla göster").
- Harita kümelemesi: Supercluster (KD-ağacı, `src/lib/clusters.ts`); haritaya yalnızca görünen alandaki kümeler/pinler eklenir.
  (Önceki leaflet.markercluster 48 bin pini her seviyede tek tek yerleştirdiği için telefonda ~6 sn ana iş parçacığını kilitliyordu.)
- Arama metinleri ilk aramada bir kez normalleştirilir (her tuş vuruşunda 48 bin metin yeniden işlenmez).


### İl / İlçe listesi

[`src/data/turkiye.json`](src/data/turkiye.json): **81 il, 973 ilçe** (plaka ve il merkezi koordinatıyla). İki bağımsız kaynaktan karşılaştırılarak üretildi (PTT posta kodu verisi ve `memleketim-tr-cities`; il ve ilçe kümeleri birebir aynı). İstemci (`src/lib/turkey.ts`) ve sunucu (`server/turkey.js`) aynı dosyayı ve aynı karşılaştırma anahtarını kullanır: büyük/küçük harf, Türkçe karakter (ç/ğ/ı/İ/ö/ş/ü) ve boşluk farkları eşleşir, kayıtlar listedeki yazımla saklanır.

- Yeni mekan formunda, filtrelerde ve yönetim panelinde il → ilçe seçimi (il değişince ilçe listesi o ilin ilçeleriyle güncellenir; filtrede "Tüm İller / Tüm İlçeler").
- Sunucu il/ilçeyi listeye göre doğrular (yeni başvuruda ikisi de zorunlu; ilçe o ile ait olmalı).
- **Geriye dönük uyum:** ili boş eski kayıtların ili her açılışta ilçe adından bulunur ve ilçe yazımı düzeltilir (aynı ad birden çok ilde varsa kaydın konumuna en yakın il). Listede olmayan serbest metin ilçeler olduğu gibi kalır; yönetici panelden il/ilçe seçerek düzeltir.
- **Harita:** konum yokken ya da reddedilmişse Türkiye geneli açılır; konum gelince kullanıcıya odaklanır. İl/ilçe filtresi seçilince harita oraya gider.

Sunucu her açılışta seed dosyasındaki, veritabanında olmayan mekanları ekler (id ile; tekrar açılışta çift kayıt oluşmaz); böylece seed'e eklenen yeni mekanlar mevcut kurulumlara da gelir. Yöneticinin panelden sildiği seed mekanları `seed_removed` tablosuna yazılır ve yeniden eklenmez.

## API

| Yöntem | Yol | Yetki | Açıklama |
|---|---|---|---|
| POST | `/api/auth/send-code` | — | `{ email, username? }` → e-postaya 6 haneli kod (`409` kayıtlı e-posta/kullanıcı adı, `429` 60 sn dolmadan) |
| POST | `/api/auth/register` | — | `{ username, email, password, code, remember? }` → `{ token, user }` (+ güvenilir cihaz çerezi) |
| POST | `/api/auth/password-reset/request` | — | `{ email }` → her zaman aynı `200` mesajı (hesap varlığı sızdırılmaz); kayıtlıysa 15 dk geçerli 6 haneli kod e-postayla gider |
| POST | `/api/auth/password-reset/confirm` | — | `{ email, code, newPassword }` → şifre güncellenir, kod silinir, tüm oturumlar/cihazlar iptal edilir (yeniden giriş gerekir) |
| POST | `/api/auth/login` | — | `{ username (veya e-posta), password, remember? }` → `{ token, user }` (+ güvenilir cihaz çerezi) |
| GET | `/api/auth/me` | kullanıcı | Oturumdaki kullanıcı |
| GET | `/api/auth/providers` | — | `{ google: boolean }` — Google butonu gösterilsin mi |
| GET | `/api/auth/google` | — | Google'a yönlendirir (state + PKCE + nonce) |
| GET | `/api/auth/google/callback` | — | Google dönüşü → `/?auth=google[&new=1]` ya da `/?auth_error=<kod>` |
| POST | `/api/auth/refresh` | `tn_device` çerezi | Güvenilir cihazla sessiz oturum tazeleme → `{ token, user }` (geçersizse `401`) |
| POST | `/api/auth/logout` | — | Bu cihazın güvenilir kaydını iptal eder, çerezi siler (`204`) |
| POST | `/api/auth/logout-all` | kullanıcı | Tüm güvenilir cihazlar + tüm erişim belirteçleri iptal (`204`) |
| GET / DELETE | `/api/auth/devices`, `/api/auth/devices/:id` | kullanıcı | Güvenilir cihazlarım (bu cihaz işaretli) / bir cihazı kaldır |
| GET | `/api/places` | — | Mekanlar + `stats` (+ girişliyse `myVote`); düzenlenmemiş OSM kayıtları hariç |
| GET | `/api/places?compact=1` | — | Tümü: `{ fields, defaults, places, rows }` — OSM satırları dizi, `places` aynı kimlikli satırın yerine geçer |
| GET | `/api/places/:id/photo` | — | Mekan fotoğrafı (liste yanıtında yalnızca `hasPhoto` bulunur) |
| GET | `/api/places/:id/reviews` | — | Yorumlu son 20 oy (yazarın görünen adı ve avatarıyla) |
| POST | `/api/places/:id/arrival` | kullanıcı | `{ wasOpen, hadPaper?, cleanliness, comfort, isPaid, priceAmount? }` varış değerlendirmesi → `{ place, contributions }` |
| POST | `/api/places/:id/reports` | kullanıcı | `{ type: 'closed' \| 'no_supplies' \| 'crowded' \| 'open' }` canlı durum bildirimi |
| PUT / DELETE | `/api/favorites/:placeId` | kullanıcı | Favoriye ekle / çıkar |
| GET / PATCH | `/api/profile` | kullanıcı | Profilim (istatistik + etkinlik) / kullanıcı adı (`409` alınmışsa), görünen ad ve biyografi |
| POST | `/api/profile/password/code` | kullanıcı | Kayıtlı e-postaya 6 haneli şifre kodu → `{ sentTo (maskeli), expiresIn, resendIn }`; 60 sn'de bir, gönderim hatasında `503` + mesaj (loglanır) |
| POST | `/api/profile/password` | kullanıcı | `{ currentPassword, newPassword }` ya da `{ code, newPassword }` (şifresiz — yalnızca Google — hesap yalnızca kodla şifre belirler); bu cihaz dışındaki oturumlar kapanır |
| PUT / DELETE | `/api/profile/avatar` | kullanıcı | `{ image: dataURL }` profil fotoğrafı yükle / kaldır |
| GET | `/api/users/:id` | — | Herkese açık profil |
| GET | `/api/avatars/:file` | — | Profil fotoğrafı (`nosniff`) |
| PUT | `/api/places/:id/vote` | kullanıcı | `{ cleanliness, comfort, isPaid, priceAmount?, comment? }` — oy ekler/günceller |
| POST | `/api/pending` | kullanıcı | Yeni mekan başvurusu (+ ilk oy); `photo` (dış mekan, data URL) zorunlu |
| GET | `/api/health` | — | Sağlık denetimi |

**Yönetim API'si** — her istekte `X-Admin-Key: <ADMIN_SECRET_KEY>` gerekir (anahtarsız/yanlış → `401`, sunucuda anahtar yoksa `503`; hatalı denemeler IP başına 15 dakikada 10 ile sınırlı). Panel bu uçları kendi sunucusu üzerinden çağırır; tarayıcı anahtarı hiç görmez.

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/api/admin/stats` | Özet sayılar (haritadaki/kalıcı kapalı mekan, şüpheli mekan, başvuru, oy, kullanıcı) |
| GET | `/api/admin/reports` | Temiz Kalp ihbar kuyruğu (mekan başına; `flagged` = ≥2 farklı kullanıcı) |
| POST | `/api/admin/reports/:placeId/approve` · `/reject` | Onayla (kalıcı kapat) / reddet |
| DELETE | `/api/admin/report-items/:id` | Tek ihbarı sil |
| GET | `/api/admin/pending` | Bekleyen başvurular (`photo`: fotoğrafın yönetim adresi) |
| GET | `/api/admin/pending/:id/photo` | Başvurunun dış mekan fotoğrafı |
| PATCH | `/api/admin/pending/:id` | Başvuruyu düzenle: `name, category, province, district, address, lat, lng, hours, accessible, babyChanging, publicAccess, toiletType, isPaid, priceAmount` (yalnızca gönderilenler; il/ilçe listeden, konum Türkiye sınırları içinde; başvuranın puanı/yorumu ve fotoğraf değişmez) |
| POST / DELETE | `/api/admin/pending/:id/approve`, `/api/admin/pending/:id` | Onayla / reddet |
| GET / POST | `/api/admin/places` | Tüm mekanlar (kapalılar dahil) / yeni mekan |
| PATCH / DELETE | `/api/admin/places/:id` | Düzenle (`{ closed: true \| false }` dahil) / kalıcı sil |
| GET / DELETE | `/api/admin/votes`, `/api/admin/votes/:id` | Oy listesi / oy sil |
| GET | `/api/admin/users`, `/api/admin/users/:id` | Kullanıcı etkinlik özeti / ayrıntı (oylar, ihbarlar, eklenen mekanlar) |
| DELETE | `/api/admin/users/:id` | Kullanıcıyı sil (oyları ve ihbarlarıyla) |

Hatalarda gövde her zaman `{ "error": "<Türkçe mesaj>" }` biçimindedir.

## Güvenlik notları

### Hız sınırlama (`server/ratelimit.js`, bellek içi)

Aşımda `429 Too Many Requests`, `Retry-After` başlığı ve `{ error, retryAfter }` gövdesi döner; mesaj Türkçedir ve ne kadar beklenmesi gerektiğini söyler (ör. “Çok fazla hatalı giriş denemesi. Lütfen 12 dakika sonra tekrar deneyin.”).

| Uç | Anahtar | Sınır |
|---|---|---|
| Tüm `/api` (fotoğraf GET'leri hariç) | IP | 300 / dakika |
| `POST /api/auth/login` | IP · **hesap** | 15 dk'da 10 hatalı · hesap başına 15 dk'da 5 hatalı (başarılı girişler sayılmaz) |
| `POST /api/auth/send-code` | IP · **hedef e-posta** | 15 dk'da 10 · e-posta başına saatte 5 (+ aynı adrese 60 sn bekleme) |
| `POST /api/auth/register` (kod doğrulama) | IP · **e-posta** | saatte 10 · e-posta başına saatte 10 hatalı (+ kod başına 5 deneme) |
| `POST /api/auth/password-reset/request` | IP · **e-posta** | 15 dk'da 10 · e-posta başına saatte 5 (kayıtlı/kayıtsız aynı; + aynı hesaba 60 sn'de bir kod) |
| `POST /api/auth/password-reset/confirm` | IP · **e-posta** | 15 dk'da 20 · e-posta başına saatte 10 hatalı (+ kod başına 5 deneme) |
| `refresh`, `logout`, `logout-all`, `devices` | IP | 5 dk'da 60 |
| Google ile giriş (`/api/auth/google*`) | IP | 10 dk'da 20 |
| Oy, bildirim, favori, profil, çıkış, cihaz iptali | IP · **kullanıcı** | dakikada 60 · kullanıcı başına dakikada 30 |
| Fotoğraf yükleme (yeni mekan, profil fotoğrafı) | kullanıcı | saatte 20 |
| Yönetim anahtarı | IP | 15 dk'da 10 hatalı |

**Gerçek istemci IP'si:** Render'da önde Cloudflare vardır ve her isteğe `CF-Connecting-IP` yazar (istemcinin gönderdiği değer korunmaz); sunucu Render'da (`RENDER` ortam değişkeni) bu başlığı kullanır. Başlık yoksa/geçersizse Express `trust proxy` (`TRUST_PROXY=1`) ile çözülen `req.ip`'ye düşer; `X-Forwarded-For`'un en solundaki (istemcinin uydurabileceği) değere güvenilmez. Başka bir barındırmada `CLIENT_IP_HEADER` ile değiştirilebilir (`none` → yalnızca trust proxy). Sunucunun sizi hangi IP ile gördüğü: `GET /api/health/ip`.

### Oturum ve çerezler

- Şifreler `scrypt` ile tuzlanarak saklanır (en fazla 128 karakter). Olmayan hesaba giriş denemesi de aynı süreyi harcar (zamanlamadan kayıtlı kullanıcı adı çıkarılamaz).
- **Her oturum sunucuda kayıtlıdır** (`trusted_devices`): ham oturum token'ı yalnızca `HttpOnly` çerezde (`tn_device`, `Path=/api/auth`), veritabanında `AUTH_SECRET` ile HMAC-SHA256 özeti durur. “Bu cihazı hatırla” açıkken 90 günlük kalıcı çerez; kapalıyken tarayıcı kapanınca silinen oturum çerezi ve 1 günlük kayıt.
- Erişim belirteci HMAC imzalı, **12 saat** geçerli ve her zaman bir oturum kaydına bağlıdır (`did`). Her istekte kayıt kontrol edilir: çıkış (`logout`), cihaz iptali, “tüm cihazlardan çıkış” ya da şifre değişikliği belirteci anında geçersiz kılar. Süresi dolunca istemci çerezle sessizce yenisini alır. “Hatırla” kapalıysa belirteç `sessionStorage`'da tutulur.
- Çerezler: `HttpOnly`, `SameSite=Lax` (Google dönüşü gibi üst düzey yönlendirmelerde gönderilir, başka sitenin POST/fetch isteklerinde gönderilmez) ve üretimde (`RENDER` ya da `NODE_ENV=production`) **her zaman `Secure`**. Yerel http geliştirmede `Secure` eklenmez.
- Bozuk, eksik, aşırı uzun ya da biçimsiz çerez ve `Authorization` başlıkları hata fırlatmaz; istek oturumsuz devam eder, geçersiz çerez silinir.

### Girdi doğrulama (`server/validate.js`)

- Tüm metin alanları yalnızca `string` kabul eder (dizi/nesne/sayı → `400`); Unicode NFC'ye çevrilir, kontrol ve görünmez/yön değiştiren karakterler atılır, uzunluk sınırları sunucuda uygulanır.
- E-posta biçimi ve uzunluğu, kullanıcı adı (3-30), şifre (6-128), 6 haneli kod, puanlar (1-5 tamsayı), ücret (0-1000, `12,5` kabul), konum (Türkiye sınırları içinde), mekan türü ([`src/data/categories.json`](src/data/categories.json): AVM, Kafe, Restoran, Belediye, Cami, Park, Diğer — istemci ve sunucu aynı listeyi kullanır; yeni tür eklemek için bu dosyaya ve `src/lib/categories.ts`'teki simge/renk tablosuna bir satır), tuvalet tipi listeleri ve yol parametreleri (mekan kimliği, sayısal kimlikler) denetlenir. Hatalı girdi veritabanına gitmeden `400` ve ne düzeltilmesi gerektiğini söyleyen bir mesajla reddedilir.
- JSON gövdesi nesne olmalı; bozuk JSON → `400`. Gövde sınırı 100 KB (fotoğraf taşıyan uçlarda 7 MB, profil fotoğrafında 3 MB) → aşımda `413`.

### Harita karoları (`src/lib/tiles.ts`, `src/components/BaseTiles.tsx`)

Harita OpenStreetMap'in standart görünümünü kullanır (`tile.openstreetmap.org`).

- OSM karo sunucusu `Referer` göndermeyen tarayıcı isteklerine **"403 Access blocked"** görseli döndürür. Yönetim paneli güvenlik için genel olarak Referer göndermez (`Referrer-Policy: no-referrer`); bu yüzden yalnızca karo isteklerinde Leaflet'in `referrerPolicy` seçeneğiyle `strict-origin-when-cross-origin` (yalnızca köken) gönderilir.
- OSM'ye hiç ulaşılamazsa (ağ/HTTP hatası) karolar otomatik olarak Esri World Street Map'ten yüklenir. Yüklenemeyen karonun yerine saydam görsel konur; hiçbiri yüklenemezse haritanın üzerinde tıklamayı engellemeyen bir bilgi kutusu ve **Tekrar dene** düğmesi çıkar, harita etkileşimli kalır.
- CARTO basemaps kullanılmaz: anahtarsız isteklere HTTP 200 ile "API KEY REQUIRED" görseli döndürüyor.

### HTTP güvenlik başlıkları (`server/security.js`)

`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` + `frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin`, üretimde `Strict-Transport-Security`; `X-Powered-By` kapalı.

**Content-Security-Policy** yalnızca kullanılan kaynaklara izin verir: kendi kökeni, Google Fonts, harita karoları (Esri, yedek OpenStreetMap France), Cloudinary ve Google profil fotoğrafları, yaya rota servisleri (`routing.openstreetmap.de`, `router.project-osrm.org`). `index.html`'deki satır içi tema betiği açılışta hesaplanan SHA-256 hash'iyle izinlidir (`unsafe-inline` / `unsafe-eval` yok). Google ile giriş tam sayfa yönlendirmeyle çalıştığı için ek izin gerekmez. JSON yanıtları `default-src 'none'` taşır.

**Google AdSense: şu an kapalı** (`server/adsense.js` → `ADS_ENABLED = false`). Hiçbir sayfada reklam betiği yok, CSP reklam
adreslerine izin vermez (`frame-src 'none'`), Gizlilik Politikası reklamdan söz etmez. Yeniden açmak için: `ADS_ENABLED = true`
yapın ve `ADSENSE_SCRIPT` ile `FUNDING_CHOICES_SCRIPT`'i `index.html`'in `<head>` kısmına birebir aynı metinle geri ekleyin
(hukuki sayfalar ve CSP kendiliğinden uyar; `server/test/adsense.test.js` ikisinin uyuştuğunu denetler). Not: AdSense,
`workers.dev` gibi paylaşılan adresleri genelde onaylamaz; kendi alan adı gerekir.

### Hata yanıtları

Beklenmeyen hatalarda istemciye yalnızca “Sunucu hatası. Lütfen biraz sonra tekrar deneyin.” ve kısa bir başvuru kodu (`ref`) döner; yığın izi, SQL hatası ve sağlayıcı yanıtları yalnızca sunucu loguna aynı kodla yazılır. Statik dosya hataları da aynı işleyiciden geçer.

### Diğer

- Örnek (herkese açık) anahtar asla kullanılmaz; yoksa rastgele üretilir.
- Fotoğraflar yalnızca JPEG / PNG / WebP / GIF olabilir (SVG reddedilir), içerik baytları kontrol edilir ve `nosniff` ile sunulur. Cloudinary'ye imzalı istekle (API secret yalnızca sunucuda), tahmin edilemez `public_id` ile yüklenir ya da yerelde rastgele adla `server/data/avatars/` ve `server/data/photos/` altında tutulur.
- **Yönetim paneli ayrı servistir**; kullanıcı uygulamasının paketinde yönetim kodu yoktur. Yönetim API'si yalnızca `ADMIN_SECRET_KEY` ile açılır (sabit süreli karşılaştırma). Panel anahtarı tarayıcıda saklamaz: 12 saatlik `HttpOnly; SameSite=Strict` (üretimde `Secure`) imzalı çerez verir; çıkış oturumu sunucuda geçersiz kılar; değiştiren istekler özel başlık ister (CSRF); sıkı CSP, `X-Frame-Options: DENY` ve `noindex` ile sunulur.
- Turso'da yabancı anahtar zinciri bağlantıya özel olduğundan mekan/kullanıcı silmede bağlı kayıtlar kodda açıkça, tek işlemde (`batch`) silinir.
- Telefonda gerçek GPS için tarayıcılar HTTPS ister (`localhost` hariç).

## Proje yapısı

```
server/
  index.js            # .env okur, uygulamayı 3001'de başlatır
  app.js              # createApp(): Express, yönetim API'si (ADMIN_SECRET_KEY)
  db.js               # libSQL (yerel dosya / Turso): şema, göçler, seed eşitleme, batch işlemler
  d1.js               # Cloudflare D1 uyarlayıcısı (db.js'in aynı API'si)
  photos.js           # fotoğraf deposu: R2 / Cloudinary / yerel disk
  mailer.js           # e-posta: Brevo / Resend / SMTP / konsol (zaman aşımı, 1 yeniden deneme, hata sınıflama)
  auth.js  stats.js  validate.js
  routes/             # auth, places, pending, admin
  seed-places.json    # İzmir başlangıç verisi (257 mekan, 111'i zincir şubesi)
  test/               # node:test
scripts/geocode-seed.mjs
scripts/d1-seed.mjs   # başlangıç mekanları → D1 SQL (her Cloudflare dağıtımında)
scripts/cf-headers.mjs  # dist/_headers (Cloudflare statik dosyaları için güvenlik başlıkları)
scripts/turso-to-d1.mjs # Turso → D1 tek seferlik veri aktarımı
worker/index.js       # Cloudflare Worker girişi (Express + D1 + R2)
wrangler.toml         # Cloudflare ayarları: D1, R2, statik dosyalar, zamanlanmış bakım
migrations/           # D1 şeması
src/
  api.ts              # fetch sarmalayıcı
  hooks/              # useAuth, usePlaces, useGeolocation, useTheme, …
  components/         # MapView, Sidebar, BottomSheet, PlaceDetail, AuthModal, LocationBanner, …
  lib/geo.ts          # mesafe + Acil algoritması (geo.test.ts)
  lib/route.ts        # OSRM yaya rotası + kuş uçuşu yedeği (route.test.ts)
admin/                # bağımsız yönetim paneli (ikinci Worker / Render servisi)
  worker.js  wrangler.toml  # Cloudflare: Service Binding ile ana Worker'a bağlanır
  server/             # Express: anahtarla giriş, httpOnly oturum, ana API'ye vekil, admin/dist sunumu
  src/                # React arayüzü (İhbarlar, Başvurular, Mekanlar, Kullanıcılar, Oylar)
  test/               # panel sunucusu entegrasyon testleri
render.yaml           # iki servisli Render Blueprint
docs/superpowers/     # tasarım ve uygulama planı
```
