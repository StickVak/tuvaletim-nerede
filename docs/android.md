# Android uygulaması (Google Play)

> **Güncel yöntem: Capacitor + AdMob (aşağıdaki ilk bölüm).** Uygulama artık GitHub Actions'ta derlenir; tam ekran AdMob
> reklamı (her 3 değerlendirmede bir) yalnızca bu yöntemle mümkündür. Eski PWABuilder / TWA anlatımı en altta duruyor.

## Capacitor ile derleme (güncel)

Uygulama (`android/`, `capacitor.config.ts`) canlı siteyi açar: sitedeki her değişiklik uygulamaya yeni APK gerekmeden
gelir. Yerel tarafta: AdMob reklamı (`src/lib/ads.ts`), Google ile girişin telefonun tarayıcısında yapılması
(`src/lib/nativeAuth.ts`, `server/appAuth.js`) ve konum izni.

**Bir kez ayarlanacaklar** (depo → Settings → Secrets and variables → Actions):

| Tür | Ad | Değer |
|---|---|---|
| Variable | `APP_URL` | `https://tuvaletim-nerede.<hesap>.workers.dev` (sonunda `/` yok) — zorunlu |
| Variable | `ADMOB_APP_ID` | AdMob → Uygulamalar → uygulama kimliği `ca-app-pub-…~…` (yoksa TEST kimliği, gerçek reklam yok) |
| Secret | `ANDROID_KEYSTORE_BASE64` | imza anahtarı dosyasının base64 hali (`base64 -w0 signing.keystore`) |
| Secret | `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | anahtarın şifreleri ve takma adı |

İmza anahtarı yoksa test için **hata ayıklama imzalı APK** üretilir (cihaza kurulur, Play'e yüklenemez).
Reklam birimi sitenin parçasıdır: Cloudflare → tuvaletim-nerede → Settings → **Build** → Variables:
`VITE_ADMOB_INTERSTITIAL_ID` = `ca-app-pub-…/…` (yoksa Google'ın test reklamı gösterilir).

**Derleme:** GitHub → Actions → **Android uygulaması** → Run workflow → sürüm kodu (her seferinde +1) ve sürüm adı →
bitince çalıştırmanın sayfasında **Artifacts** → zip içinde `app-*.apk` (cihaza kurulum) ve `app-release.aab` (Play Store).

**Notlar**
- Önceki (PWABuilder) uygulama yüklüyse yenisini kurmadan önce kaldırın: imza ve paket türü farklı.
- Zorunlu güncelleme aynen çalışır: başlangıç adresi `/?twa=1&av=<sürüm kodu>` derlemede otomatik verilir.
- AdMob, Play'de yayınlanmamış uygulamalara sınırlı reklam gönderir; mağaza girişi bağlanınca normale döner.
- Play Console → Veri güvenliği: "Cihaz veya diğer kimlikler" (reklam kimliği, AdMob) → reklam / pazarlama amacıyla
  toplanır, paylaşılır. Uygulama reklam içerir: **Evet**.

---

## Eski yöntem: PWABuilder / Trusted Web Activity

Uygulama, sitenin (`https://tuvaletim-nerede.<hesap>.workers.dev`) Play Store paketi olarak yayınlanır. Paketin içinde
Chrome'un tam ekran görünümü vardır; harita, ekranlar ve bütün özellikler siteden gelir. Bu yüzden:

- Sitede yaptığınız her değişiklik (Cloudflare dağıtımı) uygulamada **anında** görünür; Play güncellemesi gerekmez.
- Play güncellemesi yalnızca uygulamanın **kabuğu** değişince gerekir: ad, simge, renkler, başlangıç adresi, izinler.

| Ayar | Değer |
|---|---|
| Paket adı (Package ID) | `com.tuvaletimnerede.app` (yayından sonra değiştirilemez) |
| Başlangıç adresi (Start URL) | `/?twa=1&av=<sürüm kodu>` — ilk sürümde `/?twa=1&av=1` |
| Sürüm kodu (version code) | 1, 2, 3 … her yüklemede bir artar; `av` ile **aynı** olmalı |

## 1. Paketi oluşturun (PWABuilder — Android SDK kurmadan)

1. <https://www.pwabuilder.com> → site adresini girin → **Start** → **Package For Stores** → **Android** → **Generate Package**
   yerine **Options** (Edit options) açın:
   - **Package ID:** `com.tuvaletimnerede.app`
   - **App name:** `Tuvaletim Nerede?` · **Launcher name:** `Tuvaletim`
   - **App version:** `1.0.0` · **App version code:** `1`
   - **Host:** `tuvaletim-nerede.<hesap>.workers.dev` · **Start URL:** `/?twa=1&av=1`
   - **Theme color / Background color:** `#FFFFFF` · **Display mode:** Standalone
   - **Location delegation:** açık (yakındaki tuvaletler için konum izni Android'in kendi penceresiyle sorulur)
   - **Notification delegation:** kapalı · **Include source code:** açabilirsiniz (ileride Bubblewrap ile devam etmek için)
   - **Signing key:** *Create new* — ad/şehir bilgilerini doldurun.
2. **Download** → zip dosyası iner. İçinde:
   - `*.aab` — Play Console'a yükleyeceğiniz dosya
   - `signing.keystore` + `signing-key-info.txt` — **yükleme anahtarınız ve şifreleri. Bunları kaybetmeyin ve kimseyle
     paylaşmayın** (depoya eklemeyin). Sonraki her sürümü aynı anahtarla imzalamanız gerekir.
   - `assetlinks.json` — içindeki `sha256_cert_fingerprints` değeri yükleme anahtarınızın parmak izidir (2. adımda lazım).

## 2. Siteyi uygulamayla eşleştirin (adres çubuğunu kaldırmak için)

Android, siteyle uygulamanın aynı sahibe ait olduğunu `/.well-known/assetlinks.json` dosyasından doğrular. Doğrulanmazsa
uygulama açılır ama üstte bir adres çubuğu görünür. Sunucu bu dosyayı kendisi üretir; yalnızca parmak izlerini girersiniz.

Gereken **iki** parmak izi (SHA-256, `AB:CD:…` biçiminde):
1. **Yükleme anahtarı:** PWABuilder zip'indeki `assetlinks.json` → `sha256_cert_fingerprints`.
2. **Play uygulama imzalama anahtarı:** Play Console → uygulamanız → **Test ve yayınla → Kurulum → Uygulama bütünlüğü**
   (App integrity) → **Uygulama imzalama anahtarı sertifikası** → SHA-256 (ilk `.aab` yüklendikten sonra görünür).

Cloudflare → Workers & Pages → **tuvaletim-nerede** → Settings → **Variables and Secrets** → Add:
- Tür: **Text** · Ad: `ANDROID_CERT_FINGERPRINTS` · Değer: iki parmak izi virgülle, ör. `AA:BB:…:FF,11:22:…:99`
- **Deploy** deyin. Kontrol: `https://<adres>/.well-known/assetlinks.json` iki izi ve `com.tuvaletimnerede.app`'i göstermeli.

## 3. Play Console

1. Geliştirici hesabı (bir kerelik 25 $) → **Uygulama oluştur** → ad `Tuvaletim Nerede?`, dil Türkçe, Uygulama, Ücretsiz.
2. **Dahili test** (Internal testing) → yeni sürüm → `.aab`'yi yükleyin → kendinizi test kullanıcısı ekleyin → telefona
   kurup deneyin: adres çubuğu yoksa 2. adım tamamdır.
3. Mağaza girişi ve zorunlu formlar:
   - **Gizlilik politikası:** `https://<adres>/gizlilik-politikasi`
   - **Veri güvenliği** (Data safety): toplanan veriler — e-posta adresi, kullanıcı adı/görünen ad (hesap), kullanıcının
     yüklediği fotoğraflar ve yorumlar (uygulama işlevi), hesap silme imkânı var. Konum sunucuya gönderilmez (yalnızca
     cihazda; yol tarifinde rota servisine). Reklam yok. Veriler aktarımda şifrelenir (HTTPS).
   - **Reklam içeriyor mu:** Hayır (AdSense kapalı) · **İçerik derecelendirmesi** anketi · **Hedef kitle:** 18+ önerilir.
4. Kişisel (bireysel) geliştirici hesaplarında Google, üretime çıkmadan önce **kapalı testte en az 12 test kullanıcısının
   14 gün** boyunca uygulamayı kurmuş olmasını ister. Kapalı test (Closed testing) sürümü açıp test kullanıcılarını ekleyin;
   süre dolunca **Üretime erişim başvurusu** yapılır.

## 4. Yeni sürüm ve zorunlu güncelleme

1. PWABuilder'da aynı ayarlar, **aynı imza anahtarı** (*Use existing* → `signing.keystore` + şifreler), sürüm kodunu bir
   artırın (ör. 2) ve başlangıç adresini aynı sayıyla değiştirin: `/?twa=1&av=2`.
2. Play Console'a yükleyin, yayına girmesini bekleyin.
3. Eski sürümlerin artık açılmaması gerekiyorsa: yönetim paneli → **Uygulama** → *En düşük sürüm kodu* → `2` → Kaydet.
   Daha eski sürümü açan kullanıcı "Güncelleme gerekli" ekranını görür; **Güncelle** düğmesi Play Store'u açar ve
   güncellemeden uygulamaya (girişe de) erişemez. Tarayıcıdan girenler etkilenmez; çevrimdışı açılışlar engellenmez.

**Dikkat:** En düşük sürümü, yeni sürüm Play'de **yayına girmeden** yükseltmeyin; yoksa kimse uygulamayı açamaz.
Yanlışlıkla yükseltirseniz panelden geri düşürmeniz yeterlidir (anında geçerli olur).

### Nasıl çalışır
- Uygulama siteyi `/?twa=1&av=<sürüm kodu>` ile açar; site sürümü bu sekmenin oturumunda saklar ve adresten siler
  (`src/lib/appVersion.ts`). Normal Chrome sekmeleri bu bilgiyi görmez.
- Açılışta ve uygulama öne her geldiğinde `/api/app/version` sorulur (`server/android.js`); en düşük sürüm yönetim
  panelinden değişir (`settings` tablosu, `migrations/0002_settings.sql`).
- Güncelleme ekranı uygulamanın yerine çizilir (`src/components/UpdateGate.tsx`); giriş ve harita hiç yüklenmez.

### Alan adına geçince
Kendi alan adınızı aldığınızda: Cloudflare'de alan adını Worker'a bağlayın, PWABuilder'da **Host**'u yeni adresle
değiştirip yeni sürüm çıkarın (sürüm kodu +1), Google OAuth adreslerini güncelleyin. `assetlinks.json` yeni adreste de
aynı parmak izleriyle sunulur. Yeni sürüm yayına girince en düşük sürümü yükseltirseniz herkes yeni adrese geçer.
