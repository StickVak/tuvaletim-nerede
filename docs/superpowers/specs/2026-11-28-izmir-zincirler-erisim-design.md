# İzmir zincir mekanları + erişim bilgisinin kullanıcıdan toplanması — kısa tasarım

**Amaç:** İzmir haritasında bilinen zincirlerin şubeleri görünsün; tuvaletin şifreli/şifresiz olduğu bilgisi tahmin
yerine kullanıcı cevaplarından gelsin.

## 1. İzmir zincir şubeleri
- **Zincirler (kullanıcı onayı):** Kafe — Starbucks, Kahve Dünyası. Restoran — McDonald's, Burger King, KFC, Popeyes,
  Köfteci Yusuf. **Eklenmeyecek (kullanıcı isteği):** Komagene, Domino's, Özsüt, Mado, Caffè Nero, Subway, Kahve Diyarı,
  Gloria Jean's, Espressolab, Sbarro (ve paket servis pizzacıları).
- **Kaynak:** OpenStreetMap (İzmir il sınırı), il/ilçe OSM ilçe sınırlarından. Kayıtlar İzmir başlangıç listesine
  (`server/seed-places.json`, `source = 'seed'`) eklenir: "yalnızca İzmir verisi" kuralı korunur.
- Aynı şubenin nokta+alan kopyaları ve listede zaten olan mekanlar (aynı zincir, 40 m) eklenmez. Fotoğraf yok.
- Erişim bilgisi boş eklenir (aşağıdaki kullanıcı oylarıyla dolar).

## 2. Erişim bilgisi kullanıcıdan (tüm mekanlar)
- Puanlama formuna "Tuvalet şifreli miydi?" sorusu: Şifresiz / Müşteriye şifreli / (seçmezse) bilinmiyor.
  Tuvalet tipi sorusuyla aynı desen (isteğe bağlı, oy başına bir cevap, oy güncellenince değişir).
- Mekanın erişim bilgisi = kullanıcı cevaplarının çoğunluğu; cevap yoksa mekan kaydındaki değer (yönetici/başvuru);
  o da yoksa **Bilinmiyor** (türe göre tahmin — "kafe şifreli, diğerleri açık" — kaldırılır).
- "Şifresiz / Herkese Açık" filtresi yalnızca bilinen şifresizleri gösterir.
- Varış değerlendirmesi (yolculuk sonu) önceki erişim cevabını korur.

**Yaklaşımlar:** (1) seçilen — puanlarken sorulsun, çoğunluk; (2) yalnızca "Bilinmiyor" gösterip sonra toplamak —
kullanıcı (1)'i seçti. Zincir verisi için OSM (seed'e eklenerek) — eski elle doğrulanmış 37 Starbucks kaydı yerine OSM'nin
güncel 40 şubesi, diğer zincirlerle aynı yoldan.

**Başarı ölçütü:** İzmir'de onaylı 7 zincirin şubeleri haritada (doğru tür, il/ilçe İzmir'de); detayda erişim "Bilinmiyor";
bir kullanıcı "Şifresiz" oylayınca detay "Şifresiz / herkese açık" olur; testler ve derlemeler geçer.
