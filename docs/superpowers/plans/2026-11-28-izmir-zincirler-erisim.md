# İzmir Zincirleri + Kullanıcıdan Erişim Bilgisi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Erişim bilgisini (şifresiz/şifreli) kullanıcı oylarından üretmek ve İzmir'e 7 zincirin şubelerini eklemek.

**Architecture:** Oylara `public_access` sütunu (tuvalet tipi deseniyle aynı); mekanın erişimi oy çoğunluğu → kayıt değeri →
`null` (Bilinmiyor). Zincir şubeleri bir betikle OSM'den çekilip `server/seed-places.json`'a eklenir.

**Tech Stack:** Node 22, Express, libSQL, React + TS, node:test, Overpass.

**Spec:** `docs/superpowers/specs/2026-11-28-izmir-zincirler-erisim-design.md`

## Global Constraints
- Zincirler yalnızca: kafe — Starbucks, Kahve Dünyası; restoran — McDonald's, Burger King, KFC, Popeyes, Köfteci Yusuf.
- Yalnızca İzmir (`province === 'İzmir'`); fotoğraf yok; şubelerin `publicAccess` değeri `null`.
- Erişim etiketi metinleri: `true` → "Şifresiz / herkese açık", `false` → "Müşteriye şifreli", `null` → "Bilinmiyor".
- Türe göre erişim tahmini (kafe → şifreli) her yerde kaldırılır.

## Review Focus
- Eşit oy (1 şifresiz, 1 şifreli), kayıt değeri yok → `null`, kayıt değeri varsa o.
- Oy güncellenip erişim cevabı boşaltılırsa (null) eski cevap sayılmamalı.
- Varış değerlendirmesi (POST /:id/arrival) önceki erişim cevabını silmemeli.
- "Şifresiz / Herkese Açık" filtresi `null` mekanları göstermemeli.
- Şube listede zaten olan bir İzmir mekanıyla (aynı zincir, 40 m) çakışırsa eklenmemeli.

---

### Task 1: Sunucu — erişim oyları

**Files:** Modify `server/db.js` (ADDED_COLUMNS.votes += `public_access INTEGER`), `server/routes/places.js`
(parseVote, UPSERT_VOTE, voteJson, placeJson, arrival), Test `server/test/places.test.js`.

**Interfaces — Produces:** API `publicAccess: boolean | null` (mekan), `myVote.publicAccess: boolean | null`;
PUT `/api/places/:id/vote` gövdesinde isteğe bağlı `publicAccess: boolean | null`.

- [ ] Step 1: Failing tests `erişim: oy yokken null; çoğunluk; eşitlikte kayıt değeri ya da null; geçersiz değer 400;
  varış eski erişim cevabını korur` (seed kafe `seed-sb` → başta `publicAccess === null`; iki kullanıcı true, bir false →
  true; `publicAccess: 'evet'` → 400 "Geçersiz erişim seçimi.").
- [ ] Step 2: `node --test server/test/places.test.js` → FAIL.
- [ ] Step 3: `publicAccessOf(base: 0|1|null, votes) -> boolean|null` (true/false sayımı; eşit → base ?? null);
  parseVote `publicAccess` (undefined/null → null, boolean değilse hata); UPSERT/voteJson/arrival `prev.public_access`.
- [ ] Step 4: Test → PASS; `npm test` yeşil (eski "kafe varsayılanı şifreli" beklentileri spec'e göre güncellenir).
- [ ] Step 5: Commit.

### Task 2: İstemci — soru, gösterim, filtre

**Files:** Modify `src/types.ts` (`Place.publicAccess: boolean | null`, `Vote.publicAccess?: boolean | null`),
`src/components/PlaceDetail.tsx` (etiket + puanlama sorusu "Tuvalet şifreli miydi?"), `src/lib/filters.ts`
(`public: p => p.publicAccess === true`), `src/lib/compactPlaces.ts` (varsayılan `null`), Test `src/lib/filters.test.ts`.

**Interfaces — Consumes:** Task 1 API alanları.

- [ ] Step 1: Failing test `şifresiz filtresi bilinmeyenleri göstermez` (publicAccess `null` olan mekan `public` çipinde yok).
- [ ] Step 2: Run → FAIL. Step 3: uygula. Step 4: `npm test`, `npm run build`, `npm run build:admin` yeşil.
- [ ] Step 5: Tarayıcı: detayda "Bilinmiyor"; girişli kullanıcı "Şifresiz" seçip puanlayınca "Şifresiz / herkese açık". Commit.

### Task 3: İzmir zincir şubeleri

**Files:** Create `scripts/import-izmir-chains.mjs`; Modify `server/cafeChains.js` (`IZMIR_CHAINS` + `izmirChainOf(tags) ->
{ name, category } | null`), `server/seed-places.json`, Test `server/test/seed.test.js`, `server/test/cafe-chains.test.js`.

- [ ] Step 1: Failing tests — `izmirChainOf({ name: "McDonald's" }).category === 'restoran'`,
  `izmirChainOf({ name: 'Subway' }) === null`, `izmirChainOf({ name: 'Mado' }) === null`; seed: 7 zincirin her biri ≥1 şube,
  zincirli kayıtlar yalnızca bu 7 zincirden, hepsi İzmir, `publicAccess === null`, tür doğru.
- [ ] Step 2: Run → FAIL. Step 3: betik: Overpass İzmir (`ISO3166-2=TR-35`) cafe/fast_food/restaurant → `izmirChainOf`;
  ilçe İzmir ilçe sınırlarından; 30 m aynı zincir kopyası ve listedeki aynı zincir 40 m elenir; id `seed-osm-<n|w|r><id>`.
- [ ] Step 4: Betiği çalıştır, testler yeşil; tarayıcıda İzmir'de turuncu restoran ve kahverengi kafe pinleri. README. Commit + push.
