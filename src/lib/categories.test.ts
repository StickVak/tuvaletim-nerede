import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CATEGORIES, CATEGORY_ORDER, isCategory, placeholderPhoto } from './categories.ts';
import { matchesCategory } from './filters.ts';
// @ts-expect-error — sunucu modülü JS (tip bildirimi yok)
import { CATEGORIES as SERVER_CATEGORIES } from '../../server/validate.js';

const json = JSON.parse(readFileSync(new URL('../data/categories.json', import.meta.url), 'utf8')) as { id: string; label: string }[];

test('mekan türleri tek kaynaktan: JSON = istemci sırası = sunucu doğrulaması; Cami ve Restoran var, eskiler korunur', () => {
  assert.deepEqual(CATEGORY_ORDER, json.map((c) => c.id));
  assert.deepEqual(SERVER_CATEGORIES, json.map((c) => c.id));
  for (const id of ['avm', 'kafe', 'belediye', 'park', 'diger', 'cami', 'restoran']) assert.ok(CATEGORY_ORDER.includes(id as never), id);
  assert.equal(CATEGORIES.cami.label, 'Cami');
  assert.equal(CATEGORIES.restoran.label, 'Restoran');
  for (const c of CATEGORY_ORDER) {
    assert.ok(CATEGORIES[c].icon, `${c}: simge`);
    assert.match(CATEGORIES[c].from, /^#[0-9A-F]{6}$/i);
    assert.match(placeholderPhoto(c), /^data:image\/svg\+xml/, `${c}: temsili görsel`);
  }
  assert.ok(decodeURIComponent(placeholderPhoto('cami')).includes('CAMİ'), 'temsili görselde Türkçe büyük harf etiket');
});

test('mekan türü filtresi: boş = hepsi; seçilen tür; tanınmayan (eski kayıtlı) değer filtrelemez', () => {
  const places = [{ category: 'cami' as const }, { category: 'restoran' as const }, { category: 'avm' as const }];
  assert.equal(places.filter((p) => matchesCategory(p, '')).length, 3);
  assert.equal(places.filter((p) => matchesCategory(p, undefined)).length, 3);
  assert.deepEqual(places.filter((p) => matchesCategory(p, 'cami')), [{ category: 'cami' }]);
  assert.deepEqual(places.filter((p) => matchesCategory(p, 'restoran')), [{ category: 'restoran' }]);
  assert.equal(places.filter((p) => matchesCategory(p, 'eski-tur')).length, 3);
  assert.ok(isCategory('cami') && !isCategory('otel') && !isCategory(5));
});

/** WCAG göreli parlaklık ve kontrast oranı */
const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

test('harita pinleri: her türün farklı rengi var; simge beyaz daire üzerinde okunur; AVM tanıdık sarı', () => {
  const pins = CATEGORY_ORDER.map((c) => CATEGORIES[c].pin.toUpperCase());
  assert.equal(new Set(pins).size, CATEGORY_ORDER.length, 'renkler benzersiz');
  for (const c of CATEGORY_ORDER) {
    assert.match(CATEGORIES[c].pin, /^#[0-9A-F]{6}$/i, c);
    assert.ok(contrast(CATEGORIES[c].pinInk, '#FFFFFF') >= 3, `${c}: simge kontrastı ${contrast(CATEGORIES[c].pinInk, '#FFFFFF').toFixed(2)}`);
  }
  assert.equal(CATEGORIES.avm.pin, '#FFD60A');
  assert.notEqual(CATEGORIES.cami.pin, CATEGORIES.restoran.pin);
});
