# Zincir kafeler (Türkiye geneli) — kısa tasarım

**Amaç:** Haritada çok bilinen kahve zincirlerinin şubeleri de görünsün (kullanıcı onayı: "zincir olanları eklemelisin").

**Kapsam:** OSM'de `amenity=cafe` olup `brand` etiketi ya da adı bilinen bir zincirle eşleşen kayıtlar (~1.200):
Starbucks, Mado, Kahve Dünyası, Espressolab, Gloria Jean's, Arabica, Caffè Nero, Simit Sarayı, Özsüt, Coffy,
Kahve Diyarı, Coffee Lab, Brew Mood, Caribou, Kronotrop, Tchibo (+ az şubeli bilinen markalar: Costa, Petra, Walter's).

**Kapsam dışı:** markasız yerel kafeler (13.811'in geri kalanı), zincir sitelerinden veri çekme, kafe fotoğrafı
(Commons'ta şubenin değil markanın görseli var).

**Yaklaşımlar:** (1) seçilen — marka listesi + OSM, mevcut `scripts/import-osm-places.mjs` / `server/osm-places.json`
altyapısı; (2) tüm OSM kafeleri — "çok bilinen" isteğine uymuyor; (3) zincir şube listelerini kazımak — kullanım şartı/telif riski.

**Kararlar:**
- Tür `kafe`; uygulama kafeleri varsayılan "müşteriye şifreli" sayar (değişiklik yok).
- Ad: OSM adı, yoksa marka adı. Harabe/kapalı (disused vb.) kayıtlar elenir (mevcut kural).
- Kopya: aynı türden 40 m içinde seed/kullanıcı mekanı varsa eklenmez (mevcut eşitleme kuralı); içe aktarmada
  aynı şubenin nokta+alan kopyaları 30 m kuralıyla elenir.
- Kimlik `osm-<n|w|r><id>` (cami/AVM ile aynı); eşitleme yalnızca eksikleri ekler.

**Başarı ölçütü:** `server/osm-places.json` zincir kafeleri içerir; marka eşleştirme testi; tüm testler ve derlemeler geçer;
haritada kahverengi kafe pinleri görünür.
