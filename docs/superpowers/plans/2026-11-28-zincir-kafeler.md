# Zincir Kafeler Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Türkiye genelindeki bilinen kahve zinciri şubelerini OSM'den `kafe` türüyle haritaya eklemek.

**Architecture:** Marka eşleştirme saf bir modülde (`scripts/cafe-chains.mjs`); içe aktarma betiği OSM kafelerini indirip
yalnızca eşleşenleri mevcut `server/osm-places.json` satırlarına ekler. Sunucu eşitlemesi değişmez (eksikleri ekler).

**Tech Stack:** Node 22, Overpass API, node:test.

**Spec:** `docs/superpowers/specs/2026-11-28-zincir-kafeler-design.md`

## Global Constraints

- Tür `kafe`, kimlik `osm-<n|w|r><id>`, kaynak `osm`.
- Markasız yerel kafeler eklenmez; kafe fotoğrafı eklenmez (photo `null`).
- Ad: OSM `name:tr`/`name`, yoksa zincirin görünen adı; en çok 60 karakter.

## Review Focus

- "Starbucks Reserve", "Kahve Dünyası Express" gibi alt adlar → aynı zincir sayılmalı.
- "Kahve Diyarı" ≠ "Kahve Dünyası"; "Coffee Lab" ≠ "Coffee Laboratory" gibi benzer adlar karışmamalı.
- `brand` etiketi zincir adının farklı yazımı ("Caffe Nero", "Gloria Jeans") → eşleşmeli.
- Seed'de zaten olan kafe (Starbucks Alsancak) iki kez görünmemeli (eşitlemedeki 40 m kuralı).
- Kapalı/terk edilmiş şube (`disused:*`) eklenmemeli (mevcut `unusable` kuralı).

---

### Task 1: Marka eşleştirme modülü

**Files:**
- Create: `scripts/cafe-chains.mjs`
- Test: `server/test/cafe-chains.test.js`

**Interfaces:**
- Produces: `export const CAFE_CHAINS: { name: string, re: RegExp }[]`, `export function chainOf(tags: object): string | null`
  (`brand`, `name`, `name:tr` birleşik metninde ilk eşleşen zincirin görünen adı).

- [ ] **Step 1: Failing test** — `chainOf({ name: 'Starbucks Reserve' }) === 'Starbucks'`,
  `chainOf({ brand: 'Caffe Nero', name: 'X' }) === 'Caffè Nero'`, `chainOf({ name: 'Gloria Jeans Coffees' }) === "Gloria Jean's"`,
  `chainOf({ name: 'Kahve Diyarı' }) === 'Kahve Diyarı'`, `chainOf({ name: 'Kahve Dünyası Express' }) === 'Kahve Dünyası'`,
  `chainOf({ name: 'Mahalle Kahvesi' }) === null`, `chainOf({ name: 'Madonna Cafe' }) === null`.
- [ ] **Step 2:** `node --test server/test/cafe-chains.test.js` → FAIL (modül yok).
- [ ] **Step 3:** Zincirler: Starbucks, Mado, Kahve Dünyası, Espressolab, Gloria Jean's, Arabica, Caffè Nero, Simit Sarayı,
  Özsüt, Coffy, Kahve Diyarı, Coffee Lab, Brew Mood, Caribou Coffee, Kronotrop, Tchibo, Costa Coffee, Petra Roasting Co.,
  Walter's Coffee Roastery. Türkçe harfler `trKey` benzeri sadeleştirmeyle karşılaştırılır.
- [ ] **Step 4:** Test → PASS.

### Task 2: İçe aktarma betiğine kafeler

**Files:**
- Modify: `scripts/import-osm-places.mjs` (kafe indirme + il/ilçe üyeliği ayrı önbellek dosyalarında: `cafes.json`,
  `il-cafes.json`, `ilce-cafes.json`; derlemede kafe öğeleri `chainOf` ile süzülür)
- Modify: `server/osm-places.json` (yeniden üretilir)
- Modify: `server/osmPlaces.js` (`DUPLICATE_RADIUS.kafe = 40` açıkça)

- [ ] **Step 1:** Betiği çalıştır: `NODE_USE_ENV_PROXY=1 node scripts/import-osm-places.mjs <önbellek>` → çıktıda `kafe` sayısı ~1.200, cami/AVM sayıları değişmemiş (47.628 / 905).
- [ ] **Step 2:** Örnek denetim: Starbucks şubeleri il/ilçeli, `photo === null`.
- [ ] **Step 3:** `npm test`, `npm run build`, `npm run build:admin` → 0 hata.
- [ ] **Step 4:** Tarayıcıda kahverengi kafe pinleri (İstanbul/Kadıköy) görünür, detay "Kafe" ve "Müşteriye şifreli".
- [ ] **Step 5:** README'de OSM bölümüne kafe sayısı; commit + push (main ve oturum dalı).
